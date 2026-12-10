"""SQL-shape checks for term search."""

import uuid

from django.db import connection
from django.test import SimpleTestCase, TestCase
from django.test.utils import CaptureQueriesContext

from arches_search.models.models import TermSearch
from arches_search.utils.readable_nodes import ReadableNodes
from arches_search.utils.term_search.matching import (
    build_suggestion_match_filter,
    get_related_resources_by_terms,
)
from tests.integration.utils.advanced_search.test_advanced_search import (
    PERSON_A_ID,
    AdvancedSearchSetupMixin,
)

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

    def test_each_term_is_expanded_independently(self):
        sql, _ = self.compile_sql(["beef", "pork"], max_hops=1)
        self.assertEqual(sql.count('FROM "arches_search_terms"'), 2)

    def test_substring_match_escapes_like_wildcards(self):
        sql, params = (
            TermSearch.objects.filter(build_suggestion_match_filter("50%_off"))
            .query.get_compiler(connection=connection)
            .as_sql()
        )
        self.assertIn("ILIKE", sql)
        self.assertIn("%50\\%\\_off%", params)


class TermSearchWithoutHopsSqlTests(TestCase):
    """At 0 hops the terms are matched before the query is built."""

    def test_no_hops_has_no_relationship_tables(self):
        with CaptureQueriesContext(connection) as captured:
            list(
                get_related_resources_by_terms(
                    ["beef"], uuid.uuid4(), ReadableNodes(None), max_hops=0
                )
            )
        self.assertTrue(captured.captured_queries)
        for query in captured.captured_queries:
            self.assertNotIn("resource_x_resource", query["sql"])


class TermSearchMatchingTests(AdvancedSearchSetupMixin, TestCase):
    def test_terms_match_whole_words_not_substrings(self):
        def matches(text):
            return set(
                get_related_resources_by_terms(
                    [text], self.person_graph.graphid, ReadableNodes(None), max_hops=0
                ).values_list("resourceinstanceid", flat=True)
            )

        self.assertIn(PERSON_A_ID, matches("ALPHA"))
        self.assertNotIn(PERSON_A_ID, matches("LPH"))
