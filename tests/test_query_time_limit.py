import json
from unittest import mock

from django.contrib.auth.models import User
from django.db import connection
from django.test import TestCase, override_settings
from django.urls import reverse


class QueryTimeLimitTests(TestCase):
    @override_settings(SEARCH_QUERY_TIMEOUT=0.05)
    def test_a_search_past_the_limit_answers_503_asking_to_narrow_it(self):
        def run_slowly(*args, **kwargs):
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_sleep(1)")

        self.client.force_login(User.objects.create_user(username="time_limit"))
        with mock.patch(
            "arches_search.views.api.search.execute_search", side_effect=run_slowly
        ):
            response = self.client.post(
                reverse("search"), json.dumps({}), content_type="application/json"
            )

        self.assertEqual(response.status_code, 503)
        self.assertIn("Narrow it", response.json()["error"])
