"""SQL-shape checks for term search. TermSearchSqlTests compile queries without
hitting the DB; MultiModelTermSearchTests also runs them across resource models."""

import uuid

from django.contrib.auth.models import User
from django.db import connection
from django.test import SimpleTestCase, TestCase

from arches.app.models.models import GraphModel, ResourceInstance, TileModel

from arches_search.models.models import TermSearch
from arches_search.utils.readable_nodes import ReadableNodes
from arches_search.utils.search import SearchCompiler, SearchPayload
from arches_search.utils.term_search.matching import get_related_resources_by_terms

# python manage.py test tests.test_term_search_sql --settings="tests.test_settings"


class TermSearchSqlTests(SimpleTestCase):
    def compile_sql(self, terms, max_hops):
        queryset = get_related_resources_by_terms(
            terms, uuid.uuid4(), ReadableNodes(None), max_hops=max_hops
        )
        return queryset.query.get_compiler(connection=connection).as_sql()

    def test_term_subquery_is_materialized_once_per_term(self):
        sql, _ = self.compile_sql(["beef"], max_hops=2)
        self.assertEqual(sql.count('FROM "arches_search_terms"'), 1)
        self.assertEqual(sql.count("AS MATERIALIZED"), 3)

    def test_hops_are_combined_with_union(self):
        sql, _ = self.compile_sql(["beef"], max_hops=2)
        self.assertIn(" UNION ", sql)

    def test_no_hops_has_no_relationship_tables(self):
        sql, _ = self.compile_sql(["beef"], max_hops=0)
        self.assertNotIn("resource_x_resource", sql)

    def test_each_term_is_expanded_independently(self):
        sql, _ = self.compile_sql(["beef", "pork"], max_hops=1)
        self.assertEqual(sql.count('FROM "arches_search_terms"'), 2)

    def test_substring_match_escapes_like_wildcards(self):
        sql, params = self.compile_sql(["50%_off"], max_hops=0)
        self.assertIn("ILIKE", sql)
        self.assertIn("%50\\%\\_off%", params)


class MultiModelTermSearchTests(TestCase):
    """A term search over several resource models matches each term once."""

    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_superuser(
            username="multi_model_admin",
            password="password123",
            email="multi_model_admin@example.com",
        )
        cls.graphs = [
            GraphModel.objects.create(
                graphid=uuid.uuid4(),
                name=f"Model {graph_number}",
                slug=f"multi-model-graph-{graph_number}",
                isresource=True,
                is_active=True,
            )
            for graph_number in range(3)
        ]
        cls.expedition_ids = {
            cls._resource_with_value(graph, "alderaan expedition")
            for graph in cls.graphs
        }
        cls.archives_id = cls._resource_with_value(cls.graphs[0], "alderaan archives")
        cls._resource_with_value(cls.graphs[1], "tatooine survey")

    @classmethod
    def _resource_with_value(cls, graph, value):
        resource = ResourceInstance.objects.create(
            resourceinstanceid=uuid.uuid4(), graph=graph
        )
        TermSearch.objects.create(
            tileid=TileModel.objects.create(resourceinstance=resource),
            resourceinstanceid=resource,
            graph_slug=graph.slug,
            node_alias="name",
            language="en",
            datatype="string",
            value=value,
        )
        return resource.resourceinstanceid

    def _results(self, terms, max_hops=0):
        payload = SearchPayload.from_body(
            {
                "graph_slugs": [graph.slug for graph in self.graphs],
                "term_search": {"terms": terms, "max_hops": max_hops},
            }
        )
        return SearchCompiler(payload, self.admin).compile(return_counts=False).results

    def _sql(self, terms, max_hops=0):
        sql, _ = (
            self._results(terms, max_hops)
            .query.get_compiler(connection=connection)
            .as_sql()
        )
        return sql

    def test_a_term_is_matched_once_however_many_models_are_searched(self):
        for max_hops in (0, 2):
            with self.subTest(max_hops=max_hops):
                sql = self._sql(["alderaan"], max_hops)
                self.assertEqual(sql.count('FROM "arches_search_terms"'), 1)

    def test_each_term_is_matched_once(self):
        sql = self._sql(["alderaan", "expedition"])
        self.assertEqual(sql.count('FROM "arches_search_terms"'), 2)

    def test_matches_come_from_every_model(self):
        self.assertEqual(
            set(
                self._results(["alderaan"]).values_list("resourceinstanceid", flat=True)
            ),
            self.expedition_ids | {self.archives_id},
        )

    def test_every_term_must_match_in_every_model(self):
        self.assertEqual(
            set(
                self._results(["alderaan", "expedition"]).values_list(
                    "resourceinstanceid", flat=True
                )
            ),
            self.expedition_ids,
        )

    def test_an_inverted_term_excludes_its_matches_in_every_model(self):
        self.assertEqual(
            set(
                self._results(
                    ["alderaan", {"text": "archives", "inverted": True}]
                ).values_list("resourceinstanceid", flat=True)
            ),
            self.expedition_ids,
        )
