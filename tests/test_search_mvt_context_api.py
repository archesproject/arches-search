import json
import uuid
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import connection
from django.db.models import QuerySet
from django.test import TestCase, override_settings
from django.urls import reverse

from arches.app.models.models import GraphModel

from arches_search.views.api.search_mvt import (
    SearchMVTAPI,
    summarize_locations,
)

# python manage.py test tests.test_search_mvt_context_api --settings="tests.test_settings"

TILE_BYTES = b"fixed-tile"
SEARCHRESULTS_CACHES = {
    "default": {"BACKEND": "django.core.cache.backends.dummy.DummyCache"},
    "searchresults": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "mvt-context-test",
    },
    "user_permission": {
        "BACKEND": "django.core.cache.backends.dummy.DummyCache",
        "LOCATION": "user_permission_cache",
    },
}


@override_settings(CACHES=SEARCHRESULTS_CACHES)
class SearchMVTSkipsCountTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_superuser(
            username="mvt-context-admin",
            email="mvt-context@example.com",
            password="password",
        )
        cls.graph = GraphModel.objects.create(
            graphid=uuid.uuid4(),
            name="MVT",
            slug="mvt-context-graph",
            isresource=True,
            is_active=True,
        )

    def setUp(self):
        self.client.force_login(self.user)
        compile_patcher = patch(
            "arches_search.utils.search.compiler._counts_by_graph_id",
            side_effect=AssertionError("the counts should not be computed"),
        )
        compile_patcher.start()
        self.addCleanup(compile_patcher.stop)

    def _post_context(self, body):
        return self.client.post(
            reverse("search_mvt_context"),
            json.dumps(body),
            content_type="application/json",
        )

    def test_a_valid_context_is_created_without_counting(self):
        response = self._post_context({"graph_slugs": [self.graph.slug]})

        self.assertEqual(response.status_code, 200)
        self.assertIn("context_id", response.json())

    def test_an_invalid_payload_is_still_a_400(self):
        response = self._post_context(
            {
                "graph_slugs": [self.graph.slug],
                "advanced_search_queries": [
                    {
                        "graph_slug": self.graph.slug + "-typo",
                        "scope": "RESOURCE",
                        "logic": "AND",
                        "clauses": [],
                        "groups": [],
                        "aggregations": [],
                        "relationship": None,
                    }
                ],
            }
        )

        self.assertEqual(response.status_code, 400)

    def test_a_tile_is_generated_from_the_matches_without_counting(self):
        context_id = self._post_context({"graph_slugs": [self.graph.slug]}).json()[
            "context_id"
        ]

        with patch.object(
            SearchMVTAPI, "_generate_tile", return_value=TILE_BYTES
        ) as generate_tile:
            response = self.client.get(
                reverse(
                    "search_mvt",
                    kwargs={"context_id": context_id, "zoom": 6, "x": 9, "y": 24},
                )
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, TILE_BYTES)
        self.assertIsInstance(generate_tile.call_args.args[0], QuerySet)

    def test_a_context_carries_no_location_summary(self):
        response = self._post_context({"graph_slugs": [self.graph.slug]})

        self.assertNotIn("location_summary", response.json())

    def test_the_summary_is_asked_for_on_its_own_by_context(self):
        context_id = self._post_context({"graph_slugs": [self.graph.slug]}).json()[
            "context_id"
        ]
        summary = {"located_count": 1, "bounds": [-120.0, 35.0, -120.0, 35.0]}
        with patch(
            "arches_search.views.api.search_mvt.summarize_result_locations",
            return_value=summary,
        ) as summarize:
            response = self.client.get(
                reverse("search_location_summary", kwargs={"context_id": context_id})
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"location_summary": summary})
        self.assertIsInstance(summarize.call_args.args[0], QuerySet)

    def test_the_summary_of_an_unknown_context_is_a_404(self):
        response = self.client.get(
            reverse("search_location_summary", kwargs={"context_id": str(uuid.uuid4())})
        )

        self.assertEqual(response.status_code, 404)

    def test_a_summary_past_the_time_limit_is_reported_as_null(self):
        context_id = self._post_context({"graph_slugs": [self.graph.slug]}).json()[
            "context_id"
        ]
        with patch(
            "arches_search.views.api.search_mvt.summarize_result_locations",
            return_value=None,
        ):
            response = self.client.get(
                reverse("search_location_summary", kwargs={"context_id": context_id})
            )

        self.assertEqual(response.json(), {"location_summary": None})

    def test_the_summary_counts_real_matches(self):
        context_id = self._post_context({"graph_slugs": [self.graph.slug]}).json()[
            "context_id"
        ]

        response = self.client.get(
            reverse("search_location_summary", kwargs={"context_id": context_id})
        )

        self.assertEqual(
            response.json()["location_summary"],
            {"located_count": 0, "bounds": None},
        )


def _candidates(*rows):
    """A candidates query over literal (resource id, EPSG:4326 WKT) rows."""
    values = ", ".join(
        "(%s::uuid, ST_Transform(ST_GeomFromText(%s, 4326), 3857))" for _ in rows
    )
    params = [value for row in rows for value in row]
    return (
        f"SELECT * FROM (VALUES {values}) AS rows(resourceinstanceid, geom)",
        params,
    )


class LocationSummarySqlTest(TestCase):
    def test_counts_each_resource_once_and_boxes_every_geometry(self):
        first, second = str(uuid.uuid4()), str(uuid.uuid4())
        candidates_sql, params = _candidates(
            (first, "POINT(-120 35)"),
            (first, "POINT(-118 36)"),
            (second, "LINESTRING(-117 38, -115 40)"),
        )

        summary = summarize_locations(candidates_sql, params)

        self.assertEqual(summary["located_count"], 2)
        for actual, expected in zip(summary["bounds"], [-120, 35, -115, 40]):
            self.assertAlmostEqual(actual, expected, places=6)

    def test_boxes_a_polygon_from_its_corners(self):
        resource = str(uuid.uuid4())
        candidates_sql, params = _candidates(
            (resource, "POLYGON((-10 50, 30 50, 30 70, -10 70, -10 50))"),
        )

        summary = summarize_locations(candidates_sql, params)

        for actual, expected in zip(summary["bounds"], [-10, 50, 30, 70]):
            self.assertAlmostEqual(actual, expected, places=6)

    def test_gives_up_past_the_time_limit_and_restores_it(self):
        with connection.cursor() as cursor:
            cursor.execute("SELECT current_setting('statement_timeout')")
            (before,) = cursor.fetchone()

        with patch(
            "arches_search.views.api.search_mvt._location_summary_timeout_ms",
            return_value=10,
        ):
            summary = summarize_locations(
                "SELECT NULL::uuid AS resourceinstanceid, NULL::geometry AS geom "
                "FROM pg_sleep(0.5)",
                [],
            )

        self.assertIsNone(summary)
        with connection.cursor() as cursor:
            cursor.execute("SELECT current_setting('statement_timeout')")
            self.assertEqual(cursor.fetchone(), (before,))

    def test_restores_the_time_limit_after_a_summary(self):
        with connection.cursor() as cursor:
            cursor.execute("SELECT current_setting('statement_timeout')")
            (before,) = cursor.fetchone()

        summarize_locations(*_candidates((str(uuid.uuid4()), "POINT(1 2)")))

        with connection.cursor() as cursor:
            cursor.execute("SELECT current_setting('statement_timeout')")
            self.assertEqual(cursor.fetchone(), (before,))

    def test_no_locations_gives_no_bounds(self):
        summary = summarize_locations(
            "SELECT NULL::uuid AS resourceinstanceid, NULL::geometry AS geom "
            "WHERE false",
            [],
        )

        self.assertEqual(summary, {"located_count": 0, "bounds": None})
