import functools
import gzip
import logging
import uuid

from django.core.cache import caches
from django.core.cache.backends.dummy import DummyCache
from django.core.exceptions import ValidationError
from django.db import connection
from django.http import Http404, HttpResponse
from django.utils.cache import patch_vary_headers

from arches.app.models.models import Node
from arches.app.models.system_settings import settings
from arches.app.utils.betterJSONSerializer import JSONDeserializer
from arches.app.utils.response import JSONResponse
from arches.app.views.api import APIBase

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

logger = logging.getLogger(__name__)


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
            SearchCompiler(search_payload, request.user).compile(
                return_counts=False
            ).results
        except ValidationError as error:
            return JSONResponse({"error": str(error)}, status=400)

        context_id = str(uuid.uuid4())
        _get_mvt_cache().set(
            _context_cache_key(context_id), body, CONTEXT_CACHE_TIMEOUT
        )
        return JSONResponse({"context_id": context_id})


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
            search_result = SearchCompiler(
                SearchPayload.from_body(body),
                request.user,
                readable_nodes=readable_nodes,
            ).compile(return_counts=False)
        except ValidationError:
            # The context was checked as the user who created it. Another user
            # may not be able to read a node it names, and gets nothing drawn.
            return HttpResponse(b"", content_type="application/x-protobuf")

        search_results_queryset = search_result.results.values("resourceinstanceid")
        readable_geometry_nodes_queryset = readable_nodes.filter_nodes(
            Node.objects.filter(datatype="geojson-feature-collection")
        ).values("nodeid")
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
