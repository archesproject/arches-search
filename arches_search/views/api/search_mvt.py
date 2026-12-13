import functools
import gzip
import logging
import uuid

from django.core.cache import caches
from django.core.cache.backends.dummy import DummyCache
from django.core.exceptions import ValidationError
from django.db import connection
from django.db.models import BooleanField
from django.db.models.expressions import RawSQL
from django.http import Http404, HttpResponse
from django.utils.cache import patch_vary_headers

from arches.app.models.models import GeoJSONGeometry, Node, ResourceInstance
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
from arches_search.utils.sql_expressions import ValueInArray, ids_to_inline
from arches_search.views.query_time_limit import query_time_limit

MVT_LAYER_NAME = "search-results"
CONTEXT_CACHE_TIMEOUT = 3600
MVT_GZIP_LEVEL = 6
TILE_ENVELOPE_SQL = "ST_TileEnvelope(%s, %s, %s, margin => (64.0 / 4096))"
GRID_MAX_ZOOM = 14
GRID_CELL_SIZE = 64
WEB_MERCATOR_WIDTH = 40075016.685578488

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
    @query_time_limit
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
    @query_time_limit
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
        readable_geometry_nodes_queryset = readable_nodes.filter_nodes(
            Node.objects.filter(datatype="geojson-feature-collection")
        ).values("nodeid")
        try:
            search_results_queryset = self._tile_results(
                SearchPayload.from_body(body),
                request.user,
                readable_nodes,
                readable_geometry_nodes_queryset,
                zoom,
                x,
                y,
            )
        except ValidationError:
            # The context was checked as the user who created it. Another user
            # may not be able to read a node it names, and gets nothing drawn.
            return HttpResponse(b"", content_type="application/x-protobuf")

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

    def _tile_results(
        self,
        search_payload,
        user,
        readable_nodes,
        readable_geometry_nodes_queryset,
        zoom,
        x,
        y,
    ):
        """
        The search's resources to draw on this tile. A tile holding at most
        MAX_INLINED_IDS geometries searches only their resources, so it
        costs what it shows rather than what the whole search matches.
        """
        candidate_ids = self._candidate_resource_ids(
            readable_geometry_nodes_queryset, zoom, x, y
        )
        results = (
            SearchCompiler(
                search_payload,
                user,
                pre_filter=(
                    None
                    if candidate_ids is None
                    else ResourceInstance.objects.filter(
                        ValueInArray("resourceinstanceid", candidate_ids, "uuid")
                    )
                ),
                readable_nodes=readable_nodes,
                materialize_term_matches=candidate_ids is None,
            )
            .compile(return_counts=False)
            .results
        )
        if candidate_ids is None:
            return results.values("resourceinstanceid")
        visible_ids = list(results.values_list("resourceinstanceid", flat=True))
        return ResourceInstance.objects.filter(
            ValueInArray("resourceinstanceid", visible_ids, "uuid")
        ).values("resourceinstanceid")

    def _candidate_resource_ids(self, readable_geometry_nodes_queryset, zoom, x, y):
        """
        The resources with geometry in this tile, or None past
        MAX_INLINED_IDS geometries.
        """
        return ids_to_inline(
            GeoJSONGeometry.objects.filter(
                RawSQL(
                    f"geom && {TILE_ENVELOPE_SQL}",
                    (zoom, x, y),
                    output_field=BooleanField(),
                ),
                node__in=readable_geometry_nodes_queryset,
            ).values_list("resourceinstance_id", flat=True)
        )

    def _generate_tile(
        self, search_results_queryset, readable_geometry_nodes_queryset, zoom, x, y
    ):
        features_sql, features_params = self._tile_features_sql(
            search_results_queryset, readable_geometry_nodes_queryset, zoom, x, y
        )
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT ST_AsMVT(tile, %s, 4096, 'geom', 'id') "
                f"FROM ({features_sql}) AS tile",
                [MVT_LAYER_NAME, *features_params],
            )
            mvt_query_row = cursor.fetchone()
        return bytes(mvt_query_row[0]) if mvt_query_row and mvt_query_row[0] else b""

    def _tile_features_sql(
        self, search_results_queryset, readable_geometry_nodes_queryset, zoom, x, y
    ):
        """
        Below GRID_MAX_ZOOM, a grid cell holding several resources is drawn as a
        square counting them; shapes wider than a cell and lone resources are
        drawn as themselves.
        """
        sub_sql, sub_params = search_results_queryset.query.get_compiler(
            using="default"
        ).as_sql()
        node_sql, node_params = readable_geometry_nodes_queryset.query.get_compiler(
            using="default"
        ).as_sql()
        matching = f"""
            FROM geojson_geometries
            WHERE resourceinstanceid IN ({sub_sql})
            AND nodeid IN ({node_sql})
            AND geom && {TILE_ENVELOPE_SQL}
        """
        matching_params = [*sub_params, *node_params, zoom, x, y]

        if zoom >= GRID_MAX_ZOOM:
            return (
                f"""
                SELECT id, resourceinstanceid, nodeid,
                    ST_AsMVTGeom(geom, TileBBox(%s, %s, %s, 3857), 4096, 256, true)
                        AS geom
                {matching}
                """,
                [zoom, x, y, *matching_params],
            )

        # A shape wider than a cell is drawn in every tile it touches; anything
        # smaller counts in the one tile holding its point (pixels 0-4095, and
        # 4096 on the world's far edge).
        last_tile = 2**zoom - 1
        x_limit = "<=" if x == last_tile else "<"
        y_limit = "<=" if y == last_tile else "<"
        cell_meters = WEB_MERCATOR_WIDTH / 2**zoom * GRID_CELL_SIZE / 4096
        last_cell = 4096 // GRID_CELL_SIZE - 1
        cell_x = f"least(floor(ST_X(point) / {GRID_CELL_SIZE}), {last_cell})"
        cell_y = f"least(floor(ST_Y(point) / {GRID_CELL_SIZE}), {last_cell})"
        return (
            f"""
            SELECT
                CASE WHEN count(DISTINCT resourceinstanceid) = 1 THEN min(id) END AS id,
                CASE WHEN count(DISTINCT resourceinstanceid) = 1
                    THEN (array_agg(resourceinstanceid))[1] END AS resourceinstanceid,
                CASE WHEN count(DISTINCT resourceinstanceid) = 1
                    THEN (array_agg(nodeid ORDER BY id))[1] END AS nodeid,
                -- point_count, not total: core's popup fetches total clusters by node
                count(DISTINCT resourceinstanceid) AS point_count,
                CASE WHEN count(DISTINCT resourceinstanceid) = 1
                    THEN (array_agg(geom ORDER BY id))[1]
                    ELSE ST_MakeEnvelope(
                        min({cell_x}) * {GRID_CELL_SIZE},
                        min({cell_y}) * {GRID_CELL_SIZE},
                        (min({cell_x}) + 1) * {GRID_CELL_SIZE},
                        (min({cell_y}) + 1) * {GRID_CELL_SIZE}
                    ) END AS geom
            FROM (
                SELECT id, resourceinstanceid, nodeid,
                    ST_AsMVTGeom(geom, TileBBox(%s, %s, %s, 3857), 4096, 256, true)
                        AS geom,
                    ST_AsMVTGeom(
                        ST_PointOnSurface(geom), TileBBox(%s, %s, %s, 3857), 4096, 0, false
                    ) AS point,
                    (
                        ST_XMax(geom) - ST_XMin(geom) > %s
                        OR ST_YMax(geom) - ST_YMin(geom) > %s
                    ) AS is_shape
                {matching}
                -- OFFSET 0 keeps the pixel checks below out of this scan's row estimate.
                OFFSET 0
            ) AS features
            WHERE geom IS NOT NULL AND (
                is_shape OR (
                    point IS NOT NULL
                    AND ST_X(point) >= 0 AND ST_X(point) {x_limit} 4096
                    AND ST_Y(point) >= 0 AND ST_Y(point) {y_limit} 4096
                )
            )
            GROUP BY
                CASE WHEN is_shape THEN id END,
                CASE WHEN NOT is_shape THEN {cell_x} END,
                CASE WHEN NOT is_shape THEN {cell_y} END
            """,
            [zoom, x, y, zoom, x, y, cell_meters, cell_meters, *matching_params],
        )
