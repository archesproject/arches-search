import gzip
import uuid
from unittest.mock import patch

from django.contrib.auth.models import User
from django.contrib.gis.geos import GEOSGeometry
from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from arches.app.models.models import (
    GeoJSONGeometry,
    Node,
    NodeGroup,
    ResourceInstance,
    TileModel,
)
from arches_search.views.api.search_mvt import (
    SearchMVTAPI,
    _context_cache_key,
    _get_mvt_cache,
)
from tests.integration.utils.advanced_search.test_advanced_search import (
    AdvancedSearchSetupMixin,
)

# python manage.py test tests.test_search_mvt_api --settings="tests.test_settings"

TILE = b"tile" * 1000
CONTEXT_BODY = {"groups": [{"op": "and", "clauses": []}]}
TEST_CACHES = {
    "default": {"BACKEND": "django.core.cache.backends.dummy.DummyCache"},
    "searchresults": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "test_search_mvt_api",
    },
    "user_permission": {
        "BACKEND": "django.core.cache.backends.dummy.DummyCache",
        "LOCATION": "user_permission_cache",
    },
}
GENERATE_TILE = "arches_search.views.api.search_mvt.SearchMVTAPI._generate_tile"


@override_settings(CACHES=TEST_CACHES)
class SearchMVTAPITest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_superuser(
            username="mvt_admin", email="mvt@example.com", password="x"
        )

    def setUp(self):
        _get_mvt_cache().clear()
        self.addCleanup(_get_mvt_cache().clear)
        self.client.force_login(self.admin)
        self.context_id = str(uuid.uuid4())
        _get_mvt_cache().set(_context_cache_key(self.context_id), CONTEXT_BODY, 3600)

    def _get_tile(self, **headers):
        url = reverse(
            "search_mvt",
            kwargs={"context_id": self.context_id, "zoom": 6, "x": 9, "y": 24},
        )
        return self.client.get(url, **headers)

    def test_cache_set_failure_still_returns_tile(self):
        with patch(GENERATE_TILE, return_value=TILE):
            with patch.object(
                _get_mvt_cache().__class__,
                "set",
                side_effect=Exception("object too large for cache"),
            ):
                response = self._get_tile()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, TILE)

    def test_cache_get_failure_regenerates_tile(self):
        original_get = _get_mvt_cache().__class__.get

        def failing_tile_get(cache, key, *args, **kwargs):
            if key.startswith("search:mvt:tile:"):
                raise Exception("cache unavailable")
            return original_get(cache, key, *args, **kwargs)

        with patch(GENERATE_TILE, return_value=TILE) as generate_tile:
            with patch.object(_get_mvt_cache().__class__, "get", failing_tile_get):
                response = self._get_tile()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, TILE)
        generate_tile.assert_called_once()

    def test_gzip_accepted_serves_gzipped_body(self):
        with patch(GENERATE_TILE, return_value=TILE):
            response = self._get_tile(HTTP_ACCEPT_ENCODING="gzip, deflate")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Encoding"], "gzip")
        self.assertEqual(gzip.decompress(response.content), TILE)
        self.assertIn("Accept-Encoding", response["Vary"])

    def test_gzip_not_accepted_serves_raw_body(self):
        with patch(GENERATE_TILE, return_value=TILE):
            response = self._get_tile()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, TILE)
        self.assertFalse(response.has_header("Content-Encoding"))
        self.assertIn("Accept-Encoding", response["Vary"])

    def test_second_request_is_served_from_cache(self):
        with patch(GENERATE_TILE, return_value=TILE) as generate_tile:
            first = self._get_tile()
            second = self._get_tile(HTTP_ACCEPT_ENCODING="gzip")

        generate_tile.assert_called_once()
        self.assertEqual(first.content, TILE)
        self.assertEqual(gzip.decompress(second.content), TILE)
        self.assertEqual(second["Content-Encoding"], "gzip")

    def test_empty_tile_has_no_content_encoding(self):
        with patch(GENERATE_TILE, return_value=b""):
            response = self._get_tile(HTTP_ACCEPT_ENCODING="gzip")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, b"")
        self.assertFalse(response.has_header("Content-Encoding"))

    def test_unknown_context_returns_404(self):
        url = reverse(
            "search_mvt",
            kwargs={"context_id": str(uuid.uuid4()), "zoom": 6, "x": 9, "y": 24},
        )
        response = self.client.get(url)

        self.assertEqual(response.status_code, 404)


@override_settings(CACHES=TEST_CACHES)
class SearchMVTTermSearchTest(AdvancedSearchSetupMixin, TestCase):
    def setUp(self):
        _get_mvt_cache().clear()
        self.addCleanup(_get_mvt_cache().clear)
        self.client.force_login(
            User.objects.create_superuser(
                username="mvt_term_admin", email="mvt_term@example.com", password="x"
            )
        )

    def test_a_tile_searches_only_the_resources_it_holds(self):
        context_id = str(uuid.uuid4())
        body = {
            "graph_slugs": [self.person_graph.slug],
            "term_search": {
                "terms": [{"type": "string", "text": "ALPHA", "inverted": False}],
                "max_hops": 0,
            },
        }
        _get_mvt_cache().set(_context_cache_key(context_id), body, 3600)
        url = reverse(
            "search_mvt",
            kwargs={"context_id": context_id, "zoom": 14, "x": 0, "y": 0},
        )

        with CaptureQueriesContext(connection) as captured:
            response = self.client.get(url)

        self.assertEqual(response.status_code, 200)
        term_queries = [
            query["sql"]
            for query in captured.captured_queries
            if "arches_search_terms" in query["sql"]
        ]
        self.assertTrue(term_queries)
        for sql in term_queries:
            self.assertIn('"resource_instances"."resourceinstanceid" = ANY(', sql)


class SearchMVTGridTest(AdvancedSearchSetupMixin, TestCase):
    def setUp(self):
        nodegroup = NodeGroup.objects.create(nodegroupid=uuid.uuid4(), cardinality="1")
        self.location_node = Node.objects.create(
            nodeid=uuid.uuid4(),
            name="location",
            alias="location",
            datatype="geojson-feature-collection",
            graph=self.person_graph,
            nodegroup=nodegroup,
            istopnode=True,
        )
        self.location_tile = TileModel.objects.create(
            resourceinstance=self.person_a, nodegroup=nodegroup
        )

    def drawn_tiles(self, geometry, zoom):
        GeoJSONGeometry.objects.create(
            tile=self.location_tile,
            resourceinstance=self.person_a,
            node=self.location_node,
            geom=GEOSGeometry(geometry, srid=3857),
        )
        resources = ResourceInstance.objects.filter(pk=self.person_a.pk).values(
            "resourceinstanceid"
        )
        nodes = Node.objects.filter(pk=self.location_node.pk).values("nodeid")
        return {
            (x, y)
            for x in range(2**zoom)
            for y in range(2**zoom)
            if SearchMVTAPI()._generate_tile(resources, nodes, zoom, x, y)
        }

    def test_a_point_beside_a_tile_edge_is_drawn_in_one_tile(self):
        self.assertEqual(self.drawn_tiles("POINT(-100000 5000000)", zoom=1), {(0, 0)})

    def test_a_point_on_the_world_east_edge_is_drawn_in_the_last_tile(self):
        self.assertEqual(
            self.drawn_tiles("POINT(20037508.342789244 5000000)", zoom=1), {(1, 0)}
        )

    def test_resources_sharing_a_cell_are_drawn_as_a_square_counting_them(self):
        other_tile = TileModel.objects.create(
            resourceinstance=self.person_b, nodegroup=self.location_tile.nodegroup
        )
        for resource, tile, point in [
            (self.person_a, self.location_tile, "POINT(-100000 5000000)"),
            (self.person_b, other_tile, "POINT(-90000 5000000)"),
        ]:
            GeoJSONGeometry.objects.create(
                tile=tile,
                resourceinstance=resource,
                node=self.location_node,
                geom=GEOSGeometry(point, srid=3857),
            )
        resources = ResourceInstance.objects.filter(
            pk__in=[self.person_a.pk, self.person_b.pk]
        ).values("resourceinstanceid")
        nodes = Node.objects.filter(pk=self.location_node.pk).values("nodeid")
        sql, params = SearchMVTAPI()._tile_features_sql(resources, nodes, 1, 0, 0)

        with connection.cursor() as cursor:
            cursor.execute(
                f"SELECT GeometryType(geom), point_count FROM ({sql}) AS features",
                params,
            )
            self.assertEqual(cursor.fetchall(), [("POLYGON", 2)])

    def test_a_shape_wider_than_a_cell_is_drawn_in_every_tile_it_touches(self):
        self.assertEqual(
            self.drawn_tiles(
                "POLYGON((-500000 4000000, 500000 4000000, 500000 5000000, "
                "-500000 5000000, -500000 4000000))",
                zoom=1,
            ),
            {(0, 0), (1, 0)},
        )
