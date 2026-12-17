import uuid

from django.core.exceptions import ValidationError
from django.test import SimpleTestCase

from arches_search.utils.search import validate_term_search

# python manage.py test tests.test_term_search_validation --settings="tests.test_settings"


class TermSearchTermValidationTests(SimpleTestCase):
    def _term_search(self, *terms):
        return {"terms": list(terms)}

    def test_accepts_plain_string_terms(self):
        validate_term_search(self._term_search("amber"))

    def test_accepts_a_term_restricted_to_a_datatype(self):
        validate_term_search(
            self._term_search("amber", {"text": "adobe", "datatype": "reference"})
        )

    def test_rejects_an_empty_datatype(self):
        with self.assertRaises(ValidationError):
            validate_term_search(self._term_search({"text": "adobe", "datatype": ""}))

    def test_rejects_a_non_string_datatype(self):
        with self.assertRaises(ValidationError):
            validate_term_search(
                self._term_search({"text": "adobe", "datatype": ["reference"]})
            )

    def test_rejects_malformed_term_objects(self):
        item_id = str(uuid.uuid4())
        malformed_terms = {
            "no text": {"datatype": "reference"},
            "inverted is not a boolean": {"text": "adobe", "inverted": "true"},
            "id without a datatype": {"text": "adobe", "id": item_id},
            "id of a datatype with no vocabulary": {
                "text": "adobe",
                "datatype": "string",
                "id": item_id,
            },
            "id is not a UUID": {
                "text": "adobe",
                "datatype": "reference",
                "id": "adobe",
            },
        }
        for reason, term in malformed_terms.items():
            with self.subTest(reason), self.assertRaises(ValidationError):
                validate_term_search(self._term_search(term))
