import functools
import gzip
import logging
import uuid
from datetime import timedelta

from django.core.cache import caches
from django.core.cache.backends.dummy import DummyCache
from django.core.exceptions import ValidationError
from django.db import OperationalError, connection, transaction
from django.http import Http404, HttpResponse
from django.utils import timezone
from django.utils.cache import patch_vary_headers

from arches.app.models.models import Node
from arches.app.models.system_settings import settings
from arches.app.utils.betterJSONSerializer import JSONDeserializer
from arches.app.utils.response import JSONResponse
from arches.app.views.api import APIBase

from arches_search.models.models import SearchResultSet, SearchResultSetMember
from arches_search.utils.readable_nodes import ReadableNodes
from arches_search.utils.search import (
    SearchCompiler,
    SearchPayload,
    validate_search_payload,
)

MVT_LAYER_NAME = "search-results"
CONTEXT_CACHE_TIMEOUT = 3600
MVT_GZIP_LEVEL = 6

# A line or polygon narrower than this many screen pixels at a tile's zoom is
# sent as a point (with collapsed = true), so it is drawn as a marker instead
# of disappearing. Below about one pixel, ST_AsMVTGeom drops it entirely.
MIN_VISIBLE_FEATURE_PIXELS = 6
TILE_SIZE_PIXELS = 256
WEB_MERCATOR_WORLD_WIDTH_METERS = 40075016.68557849

# Takes one parameter: the collapse threshold in EPSG:3857 meters.
IS_COLLAPSED_SQL = """(
    GeometryType(geom) NOT IN ('POINT', 'MULTIPOINT')
    AND GREATEST(ST_XMax(geom) - ST_XMin(geom), ST_YMax(geom) - ST_YMin(geom)) < %s
)"""

# A summary that takes longer than this is given up, and reported as not
# available rather than holding anything up. Overridable in settings.
DEFAULT_LOCATION_SUMMARY_TIMEOUT_MS = 5000
QUERY_CANCELED_SQLSTATE = "57014"

# How many matches have a readable location, and the box around them in
# EPSG:4326 (west, south, east, north). Formatted with candidates_sql, a
# query giving resourceinstanceid and geom (EPSG:3857) per geometry.
#
# The box is taken where the geometries are stored and only it is converted:
# Web Mercator maps a box to a box, so the result is the same as converting
# every geometry first, without converting every vertex of every match.
LOCATION_SUMMARY_SQL = """
    SELECT
        located_count,
        ST_XMin(extent),
        ST_YMin(extent),
        ST_XMax(extent),
        ST_YMax(extent)
    FROM (
        SELECT
            COUNT(DISTINCT resourceinstanceid) AS located_count,
            ST_Transform(
                ST_SetSRID(ST_Extent(geom)::geometry, 3857), 4326
            ) AS extent
        FROM ({candidates_sql}) AS candidates
    ) AS summary
"""

# Saves a context's matches. Formatted with results_sql, the search's query
# giving resourceinstanceid; the first parameter is the result set's id.
SAVE_RESULT_SET_MEMBERS_SQL = """
    INSERT INTO arches_search_result_set_members (result_set_id, resourceinstanceid)
    SELECT DISTINCT %s::uuid, results.resourceinstanceid
    FROM ({results_sql}) AS results
"""

logger = logging.getLogger(__name__)


def _queryset_sql(queryset):
    return queryset.query.get_compiler(using="default").as_sql()


def _readable_geometry_nodes(readable_nodes):
    return readable_nodes.filter_nodes(
        Node.objects.filter(datatype="geojson-feature-collection")
    ).values("nodeid")


def _location_summary_timeout_ms():
    return int(
        getattr(
            settings,
            "ARCHES_SEARCH_LOCATION_SUMMARY_TIMEOUT_MS",
            DEFAULT_LOCATION_SUMMARY_TIMEOUT_MS,
        )
    )


def _is_query_canceled(error):
    cause = error.__cause__
    sqlstate = getattr(cause, "sqlstate", None) or getattr(cause, "pgcode", None)
    return sqlstate == QUERY_CANCELED_SQLSTATE


def summarize_locations(candidates_sql, params):
    """
    {"located_count": int, "bounds": [west, south, east, north] | None}, or
    None when the query runs past the time limit.
    """
    try:
        # The time limit is set for this transaction only. If the query is
        # cancelled, rolling the transaction (or savepoint) back undoes it;
        # otherwise it is put back before the transaction ends, in case this
        # runs inside a longer one.
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SELECT current_setting('statement_timeout')")
            (previous_timeout,) = cursor.fetchone()
            cursor.execute(
                "SELECT set_config('statement_timeout', %s, true)",
                [str(_location_summary_timeout_ms())],
            )
            cursor.execute(
                LOCATION_SUMMARY_SQL.format(candidates_sql=candidates_sql), params
            )
            located_count, west, south, east, north = cursor.fetchone()
            cursor.execute(
                "SELECT set_config('statement_timeout', %s, true)",
                [previous_timeout],
            )
    except OperationalError as error:
        if not _is_query_canceled(error):
            raise
        logger.warning(
            "Location summary gave up after %s ms", _location_summary_timeout_ms()
        )
        return None
    bounds = None
    if located_count:
        bounds = [west, south, east, north]
    return {"located_count": located_count, "bounds": bounds}


def summarize_result_locations(search_results_queryset, geometry_nodes_queryset):
    results_sql, results_params = _queryset_sql(search_results_queryset)
    nodes_sql, nodes_params = _queryset_sql(geometry_nodes_queryset)
    return summarize_locations(
        f"""
        SELECT resourceinstanceid, geom
        FROM geojson_geometries
        WHERE resourceinstanceid IN ({results_sql})
        AND nodeid IN ({nodes_sql})
        """,
        [*results_params, *nodes_params],
    )


def _compile_search_results(search_payload, user, readable_nodes):
    return (
        SearchCompiler(search_payload, user, readable_nodes=readable_nodes)
        .compile(return_counts=False)
        .results.values("resourceinstanceid")
    )


def save_result_set(context_id, search_results_queryset, user):
    """Saves the resources a context's search matches, in the database, so
    nothing passes through Python however many there are."""
    results_sql, results_params = _queryset_sql(search_results_queryset)
    with transaction.atomic():
        SearchResultSet.objects.create(context_id=context_id, user_id=user.id)
        with connection.cursor() as cursor:
            cursor.execute(
                SAVE_RESULT_SET_MEMBERS_SQL.format(results_sql=results_sql),
                [context_id, *results_params],
            )


def delete_expired_result_sets():
    """Result sets outlive their context only by accident; the database
    deletes their members with them."""
    expiry = timezone.now() - timedelta(seconds=CONTEXT_CACHE_TIMEOUT)
    SearchResultSet.objects.filter(created_at__lt=expiry).delete()


def saved_search_results(context_id, user):
    """The saved matches of a context, or None when there are none saved for
    this user: another user's list may hold resources they cannot read."""
    result_set = SearchResultSet.objects.filter(context_id=context_id).first()
    if result_set is None or result_set.user_id != user.id:
        return None
    return SearchResultSetMember.objects.filter(result_set_id=context_id).values(
        "resourceinstanceid"
    )


def search_results_for_context(context_id, body, user, readable_nodes):
    """A context's matches for this user: the saved list when there is one,
    otherwise the search run again with the user's own permissions. Running
    it again raises ValidationError if the user cannot read a node it names.
    """
    saved_results = saved_search_results(context_id, user)
    if saved_results is not None:
        return saved_results
    return _compile_search_results(SearchPayload.from_body(body), user, readable_nodes)


# Read as the tiles are, so it counts only what the user will see drawn
def summarize_search_locations(context_id, body, user):
    readable_nodes = ReadableNodes(user)
    return summarize_result_locations(
        search_results_for_context(context_id, body, user, readable_nodes),
        _readable_geometry_nodes(readable_nodes),
    )


@functools.cache
def _locmem_fallback():
    from django.core.cache.backends.locmem import LocMemCache

    return LocMemCache("arches_search_mvt", {})


def _get_mvt_cache():
    for cache_alias in ("searchresults", "default"):
        try:
            backend = caches[cache_alias]
            if not isinstance(backend, DummyCache):
                return backend
        except Exception:
            continue
    return _locmem_fallback()


def collapse_threshold_meters(zoom):
    """Width in EPSG:3857 meters of MIN_VISIBLE_FEATURE_PIXELS at a zoom level."""
    meters_per_pixel = WEB_MERCATOR_WORLD_WIDTH_METERS / (TILE_SIZE_PIXELS * 2**zoom)
    return MIN_VISIBLE_FEATURE_PIXELS * meters_per_pixel


def _context_cache_key(context_id):
    return f"search:mvt:{context_id}"


def _tile_cache_key(context_id, user_id, zoom, x, y):
    return f"search:mvt:tile:gz:{context_id}:{user_id}:{zoom}:{x}:{y}"


def _tile_response(request, gzipped_tile: bytes) -> HttpResponse:
    if not gzipped_tile:
        return HttpResponse(b"", content_type="application/x-protobuf")

    if "gzip" in request.META.get("HTTP_ACCEPT_ENCODING", ""):
        response = HttpResponse(gzipped_tile, content_type="application/x-protobuf")
        response["Content-Encoding"] = "gzip"
    else:
        response = HttpResponse(
            gzip.decompress(gzipped_tile), content_type="application/x-protobuf"
        )
    patch_vary_headers(response, ("Accept-Encoding",))
    return response


class EmptySearchTileAPI(APIBase):
    def get(self, request, **_):
        return HttpResponse(b"", content_type="application/x-protobuf")


class SearchMVTContextAPI(APIBase):
    def post(self, request):
        body = JSONDeserializer().deserialize(request.body)

        # Checked here, not at tile time, where there is no way to report it.
        # Compiling catches what a shape check cannot, like an unknown node.
        try:
            search_payload = SearchPayload.from_body(body)
            validate_search_payload(search_payload)
            search_results_queryset = _compile_search_results(
                search_payload, request.user, ReadableNodes(request.user)
            )
        except ValidationError as error:
            return JSONResponse({"error": str(error)}, status=400)

        context_id = str(uuid.uuid4())
        # Run once here, so no tile or summary runs the search again
        delete_expired_result_sets()
        save_result_set(context_id, search_results_queryset, request.user)
        _get_mvt_cache().set(
            _context_cache_key(context_id), body, CONTEXT_CACHE_TIMEOUT
        )
        return JSONResponse({"context_id": context_id})


class SearchLocationSummaryAPI(APIBase):
    """The location summary of a context made earlier, asked for on its own,
    and only while a page shows it, so the results and tiles that need the
    context never wait for it."""

    def get(self, request, context_id):
        body = _get_mvt_cache().get(_context_cache_key(context_id))
        if body is None:
            raise Http404()
        try:
            summary = summarize_search_locations(context_id, body, request.user)
        except ValidationError:
            # As for tiles: another user may not be able to read a node the
            # context names
            summary = None
        return JSONResponse({"location_summary": summary})


class SearchMVTAPI(APIBase):
    def get(self, request, context_id, zoom, x, y):
        mvt_cache = _get_mvt_cache()
        body = mvt_cache.get(_context_cache_key(context_id))
        if body is None:
            raise Http404()

        tile_key = _tile_cache_key(context_id, request.user.id, zoom, x, y)
        try:
            cached_tile = mvt_cache.get(tile_key)
        except Exception as error:
            logger.warning("MVT tile cache read failed for %s: %s", tile_key, error)
            cached_tile = None
        if cached_tile is not None:
            return _tile_response(request, cached_tile)

        readable_nodes = ReadableNodes(request.user)
        try:
            search_results_queryset = search_results_for_context(
                context_id, body, request.user, readable_nodes
            )
        except ValidationError:
            # The context was checked as the user who created it. Another user
            # may not be able to read a node it names, and gets nothing drawn.
            return HttpResponse(b"", content_type="application/x-protobuf")

        readable_geometry_nodes_queryset = _readable_geometry_nodes(readable_nodes)
        mvt_tile = self._generate_tile(
            search_results_queryset, readable_geometry_nodes_queryset, zoom, x, y
        )

        gzipped_tile = (
            gzip.compress(mvt_tile, compresslevel=MVT_GZIP_LEVEL) if mvt_tile else b""
        )

        # An oversized or unavailable cache must not fail the request.
        try:
            mvt_cache.set(tile_key, gzipped_tile, settings.TILE_CACHE_TIMEOUT)
        except Exception as error:
            logger.warning("MVT tile cache write failed for %s: %s", tile_key, error)

        return _tile_response(request, gzipped_tile)

    def _generate_tile(
        self, search_results_queryset, readable_geometry_nodes_queryset, zoom, x, y
    ):
        compiler = search_results_queryset.query.get_compiler(using="default")
        sub_sql, sub_params = compiler.as_sql()
        node_compiler = readable_geometry_nodes_queryset.query.get_compiler(
            using="default"
        )
        node_sql, node_params = node_compiler.as_sql()

        with connection.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT ST_AsMVT(tile, %s, 4096, 'geom', 'id') FROM (
                    SELECT
                        id,
                        resourceinstanceid,
                        nodeid,
                        collapsed,
                        ST_AsMVTGeom(
                            CASE WHEN collapsed
                                THEN ST_PointOnSurface(geom)
                                ELSE geom
                            END,
                            TileBBox(%s, %s, %s, 3857),
                            4096,
                            256,
                            false
                        ) AS geom
                    FROM (
                        SELECT
                            id,
                            resourceinstanceid,
                            nodeid,
                            geom,
                            {IS_COLLAPSED_SQL} AS collapsed
                        FROM geojson_geometries
                        WHERE resourceinstanceid IN ({sub_sql})
                        AND nodeid IN ({node_sql})
                        AND geom && ST_TileEnvelope(
                            %s, %s, %s, margin => (64.0 / 4096)
                        )
                    ) AS candidates
                ) AS tile
                """,
                [
                    MVT_LAYER_NAME,
                    zoom,
                    x,
                    y,
                    collapse_threshold_meters(zoom),
                    *sub_params,
                    *node_params,
                    zoom,
                    x,
                    y,
                ],
            )
            mvt_query_row = cursor.fetchone()
        return bytes(mvt_query_row[0]) if mvt_query_row and mvt_query_row[0] else b""
