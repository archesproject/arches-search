import json
import uuid
from unittest import mock

from django.contrib.auth.models import User
from django.db import connection
from django.test import TestCase, override_settings
from django.urls import reverse

from arches.app.models.models import GraphModel, ResourceInstance
from arches.app.utils.permission_backend import assign_perm
from arches_search.utils.search import SearchCompiler

# python manage.py test tests.test_search_definition_counts --settings="tests.test_settings"


class SearchDefinitionCountsAPITest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = User.objects.create_user(
            username="search_definition_counts_user", password="password123"
        )

        cls.graph = GraphModel.objects.create(
            graphid=uuid.uuid4(),
            slug="search-definition-counts-test-graph",
            isresource=True,
            is_active=True,
        )

        cls.visible_resource_one = ResourceInstance.objects.create(
            resourceinstanceid=uuid.uuid4(), graph=cls.graph
        )
        cls.visible_resource_two = ResourceInstance.objects.create(
            resourceinstanceid=uuid.uuid4(), graph=cls.graph
        )
        assign_perm("view_resourceinstance", cls.user, cls.visible_resource_one)
        assign_perm("view_resourceinstance", cls.user, cls.visible_resource_two)

    def setUp(self):
        self.client.force_login(self.user)

    def _post_counts(self, items):
        return self.client.post(
            reverse("search_definition_counts"),
            json.dumps({"items": items}),
            content_type="application/json",
        )

    def test_returns_count_for_a_single_item(self):
        response = self._post_counts(
            [{"id": "card-1", "body": {"graph_slugs": [self.graph.slug]}}]
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"counts": {"card-1": 2}})

    def test_returns_counts_for_multiple_items_independently(self):
        response = self._post_counts(
            [
                {"id": "card-1", "body": {"graph_slugs": [self.graph.slug]}},
                {"id": "card-2", "body": {"graph_slugs": []}},
            ]
        )

        self.assertEqual(response.status_code, 200)
        counts = response.json()["counts"]
        self.assertEqual(counts["card-1"], 2)
        # Selecting nothing returns nothing.
        self.assertEqual(counts["card-2"], 0)

    def test_empty_items_returns_empty_counts(self):
        response = self._post_counts([])

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"counts": {}})

    def test_malformed_item_falls_back_to_none_and_other_items_still_succeed(self):
        response = self._post_counts(
            [
                {"id": "malformed", "body": {"graph_slugs": "not-a-list"}},
                {"id": "good", "body": {"graph_slugs": [self.graph.slug]}},
            ]
        )

        self.assertEqual(response.status_code, 200)
        counts = response.json()["counts"]
        self.assertIsNone(counts["malformed"])
        self.assertEqual(counts["good"], 2)

    @override_settings(SEARCH_QUERY_TIMEOUT=0.05)
    def test_a_count_past_the_time_limit_falls_back_to_none_alone(self):
        compile_counts = SearchCompiler.compile
        slow_calls = []

        def compile_slowly_once(compiler, *args, **kwargs):
            if not slow_calls:
                slow_calls.append(compiler)
                with connection.cursor() as cursor:
                    cursor.execute("SELECT pg_sleep(1)")
            return compile_counts(compiler, *args, **kwargs)

        with mock.patch.object(
            SearchCompiler, "compile", autospec=True, side_effect=compile_slowly_once
        ):
            response = self._post_counts(
                [
                    {"id": "slow", "body": {"graph_slugs": [self.graph.slug]}},
                    {"id": "good", "body": {"graph_slugs": [self.graph.slug]}},
                ]
            )

        self.assertEqual(response.json(), {"counts": {"slow": None, "good": 2}})

    def _post(self, url_name, body):
        return self.client.post(
            reverse(url_name), json.dumps(body), content_type="application/json"
        )

    def test_a_search_without_counts_still_knows_there_is_a_next_page(self):
        response = self._post(
            "search",
            {
                "graph_slugs": [self.graph.slug],
                "include_counts": False,
                "pagination": {"page": 1, "page_size": 1},
            },
        )

        pagination = response.json()["pagination"]
        self.assertIsNone(pagination["total_results"])
        self.assertTrue(pagination["has_next"])
        self.assertEqual(len(response.json()["resources"]), 1)

    def test_a_search_with_counts_knows_where_its_pages_end(self):
        for page, has_next in ((1, True), (2, False)):
            with self.subTest(page=page):
                response = self._post(
                    "search",
                    {
                        "graph_slugs": [self.graph.slug],
                        "pagination": {"page": page, "page_size": 1},
                    },
                )
                self.assertEqual(response.json()["pagination"]["has_next"], has_next)
                self.assertEqual(len(response.json()["resources"]), 1)

    def test_counts_come_from_their_own_endpoint(self):
        response = self._post("search_counts", {"graph_slugs": [self.graph.slug]})

        self.assertEqual(response.json()["total_results"], 2)
        self.assertEqual(
            [
                (row["graph_id"], row["count"])
                for row in response.json()["resource_type_counts"]
            ],
            [(str(self.graph.graphid), 2)],
        )
