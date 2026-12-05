"""
Shape checks for the search payload, run before anything compiles.

Each advanced search payload validates itself as it compiles, where the
registries are available; what is checked here is the shape of the keys around
them.
"""

import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.utils.translation import gettext as _

from arches_search.indexing.indexing_factory import IndexingFactory


def _positive_integer(value) -> bool:
    # bool is an int subclass, and True would otherwise pass as page 1.
    return isinstance(value, int) and not isinstance(value, bool) and value >= 1


def validate_paging(page, page_size) -> None:
    """
    Checked here so bad paging is a 400. Left to Paginator, a non-integer page
    raises PageNotAnInteger and page_size 0 raises ZeroDivisionError -- neither
    is a ValidationError, so both would surface as a 500.

    The ceiling is core's API_MAX_PAGE_SIZE, the limit its own APIs page by.
    """
    if not _positive_integer(page):
        raise ValidationError(_("page must be a positive integer."))

    max_page_size = settings.API_MAX_PAGE_SIZE
    if not _positive_integer(page_size) or page_size > max_page_size:
        raise ValidationError(
            _("page_size must be an integer between 1 and %(max)s.")
            % {"max": max_page_size}
        )


def _is_valid_term(term) -> bool:
    # A string matches any datatype; an object may restrict its text to one
    # datatype, name a vocabulary item by id, or be inverted.
    if isinstance(term, str):
        return bool(term)
    if not isinstance(term, dict) or not _non_empty_string(term.get("text")):
        return False
    if "datatype" in term and not _non_empty_string(term["datatype"]):
        return False
    if "inverted" in term and not isinstance(term["inverted"], bool):
        return False
    if "id" not in term:
        return True
    if term.get("datatype") not in IndexingFactory().vocabulary_datatypes():
        return False
    try:
        uuid.UUID(str(term["id"]))
    except ValueError:
        return False
    return True


def _non_empty_string(value) -> bool:
    return isinstance(value, str) and bool(value)


def validate_term_search(term_search):
    """
    One object, not a list of typed entries.

    The geometry and date filters that used to sit beside this are advanced
    search clauses now, so there is nothing left to discriminate between.
    """
    if term_search is None:
        return

    if not isinstance(term_search, dict):
        raise ValidationError(_("term_search must be an object."))

    terms = term_search.get("terms")
    if not isinstance(terms, list) or not all(_is_valid_term(term) for term in terms):
        raise ValidationError(
            _(
                "term_search terms must be a list of non-empty strings, or of "
                "objects with a non-empty text, an optional datatype, an optional "
                "vocabulary item id and an optional inverted flag."
            )
        )

    max_hops = term_search.get("max_hops", 0)
    if not isinstance(max_hops, int) or isinstance(max_hops, bool) or max_hops < 0:
        raise ValidationError(_("term_search max_hops must be a non-negative integer."))


def validate_advanced_search_queries(advanced_search_queries):
    """
    Check the shape of the list itself; each entry is validated as it compiles.

    Two entries for one graph would mean one of them is silently ignored, so
    that is rejected rather than resolved by ordering.
    """
    if advanced_search_queries is None:
        return

    if not isinstance(advanced_search_queries, list):
        raise ValidationError(
            _("advanced_search_queries must be a list of advanced search payloads.")
        )

    seen_graph_slugs = set()
    for index, graph_payload in enumerate(advanced_search_queries):
        if not isinstance(graph_payload, dict):
            raise ValidationError(
                _("advanced_search_queries[%(index)s] must be an object."),
                params={"index": index},
            )

        graph_slug = graph_payload.get("graph_slug")
        if not isinstance(graph_slug, str) or not graph_slug:
            raise ValidationError(
                _(
                    "advanced_search_queries[%(index)s] requires a non-empty "
                    "graph_slug naming the resource model it filters."
                ),
                params={"index": index},
            )

        if graph_slug in seen_graph_slugs:
            raise ValidationError(
                _(
                    "advanced_search_queries has more than one entry for graph "
                    "%(graph_slug)s; each graph may be addressed once."
                ),
                params={"graph_slug": graph_slug},
            )
        seen_graph_slugs.add(graph_slug)


def validate_graph_slugs(graph_slugs):
    """
    The selector itself: which resource models are searched.

    A bare string would otherwise be iterated a character at a time, selecting
    no resource model and returning nothing -- a search that looks like it ran
    and found no matches.
    """
    if graph_slugs is None:
        return

    if not isinstance(graph_slugs, list) or not all(
        isinstance(graph_slug, str) and graph_slug for graph_slug in graph_slugs
    ):
        raise ValidationError(_("graph_slugs must be a list of non-empty strings."))


def validate_resource_set_id(resource_set_id) -> None:
    """
    Checked here so a malformed id is a 400 rather than a database error when
    the compiler looks the set up.
    """
    if resource_set_id is None:
        return

    try:
        uuid.UUID(str(resource_set_id))
    except ValueError:
        raise ValidationError(_("resource_set_id must be a UUID."))


def validate_search_payload(search_payload) -> None:
    """
    Every check that applies to the filtering half of a request.

    Grouped so the endpoints that compile a payload without running a whole
    search -- the export, the map tiles -- cannot drift out of step with the
    search endpoint on what they accept.
    """
    validate_graph_slugs(search_payload.graph_slugs)
    validate_term_search(search_payload.term_search)
    validate_advanced_search_queries(search_payload.advanced_search_queries)
    validate_resource_set_id(search_payload.resource_set_id)
