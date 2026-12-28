import gzip
import uuid
from unittest.mock import patch

from django.contrib.auth.models import User
from django.db import connection
from django.test import TestCase, override_settings
from django.urls import reverse

from arches_search.views.api.search_mvt import (
    IS_COLLAPSED_SQL,
    MIN_VISIBLE_FEATURE_PIXELS,
    SearchMVTAPI,
    _context_cache_key,
    _get_mvt_cache,
    collapse_threshold_meters,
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


# A 25 m x 29 m polygon (about the size of a building).
SMALL_POLYGON_WKT = (
    "POLYGON((-13189000 4040000, -13188975 4040000, -13188975 4040029, "
    "-13189000 4040029, -13189000 4040000))"
)
LARGE_POLYGON_WKT = "POLYGON((0 0, 2000000 0, 2000000 2000000, 0 2000000, 0 0))"
SHORT_LINE_WKT = "LINESTRING(0 0, 30 0)"
POINT_WKT = "POINT(0 0)"
MULTIPOINT_WKT = "MULTIPOINT((0 0), (5 0))"


class CollapseThresholdTest(TestCase):
    def test_threshold_at_zoom_zero_spans_the_minimum_pixels(self):
        # A 256 px world at zoom 0 is about 156,543 m per pixel.
        self.assertAlmostEqual(
            collapse_threshold_meters(0),
            MIN_VISIBLE_FEATURE_PIXELS * 156543.03392804097,
            places=3,
        )

    def test_threshold_halves_with_each_zoom_level(self):
        for zoom in range(0, 22):
            with self.subTest(zoom=zoom):
                self.assertAlmostEqual(
                    collapse_threshold_meters(zoom + 1) * 2,
                    collapse_threshold_meters(zoom),
                )


class IsCollapsedSqlTest(TestCase):
    def _is_collapsed(self, wkt, zoom):
        with connection.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT {IS_COLLAPSED_SQL}
                FROM (SELECT ST_GeomFromText(%s, 3857) AS geom) AS candidates
                """,
                [collapse_threshold_meters(zoom), wkt],
            )
            return cursor.fetchone()[0]

    def test_small_polygon_collapses_at_low_zoom(self):
        self.assertTrue(self._is_collapsed(SMALL_POLYGON_WKT, 3))

    def test_small_polygon_is_drawn_as_a_shape_once_large_enough(self):
        self.assertFalse(self._is_collapsed(SMALL_POLYGON_WKT, 16))

    def test_short_line_collapses_at_low_zoom(self):
        self.assertTrue(self._is_collapsed(SHORT_LINE_WKT, 3))

    def test_large_polygon_never_collapses(self):
        self.assertFalse(self._is_collapsed(LARGE_POLYGON_WKT, 0))

    def test_points_never_collapse(self):
        for wkt in (POINT_WKT, MULTIPOINT_WKT):
            with self.subTest(wkt=wkt):
                self.assertFalse(self._is_collapsed(wkt, 0))
