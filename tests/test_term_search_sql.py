"""SQL-shape checks for term search; these compile queries without hitting the DB."""

import uuid

from django.db import connection
from django.test import SimpleTestCase

from arches_search.utils.readable_nodes import ReadableNodes
from arches_search.utils.term_search.matching import get_resources_by_terms

# python manage.py test tests.test_term_search_sql --settings="tests.test_settings"


class TermSearchSqlTests(SimpleTestCase):
    def compile_sql(self, terms):
        queryset = get_resources_by_terms(terms, uuid.uuid4(), ReadableNodes(None))
        return queryset.query.get_compiler(connection=connection).as_sql()

    def test_each_term_is_matched_independently(self):
        sql, _ = self.compile_sql(["beef", "pork"])
        self.assertEqual(sql.count('FROM "arches_search_terms"'), 2)

    def test_substring_match_escapes_like_wildcards(self):
        sql, params = self.compile_sql(["50%_off"])
        self.assertIn("ILIKE", sql)
        self.assertIn("%50\\%\\_off%", params)
