from django.contrib.postgres.search import SearchQuery, SearchVector
from django.db.models import BooleanField, Exists, F, Func, OuterRef, Q, Value

from arches.app.models.models import ResourceInstance
from arches_search.models.models import TermSearch, UUIDSearch
from arches_search.utils.sql_expressions import ValueInArray, ids_to_inline
from arches_search.utils.term_search.relationship_expansion import (
    MaterializedSubquery,
    expand_matches_via_relationships,
)
from arches_search.utils.vocabulary_hierarchy import NARROWER_OR_SELF, expand_hierarchy


def _contains_ignoring_case(term_text, field="value"):
    """
    `field ILIKE '%term%'`. Unlike icontains (UPPER(field) LIKE UPPER(...)), this is
    served by the gin_trgm_ops index on TermSearch.value and can be BitmapOr'd
    with the search_vector match.
    """
    escaped_term = (
        term_text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    )
    return Func(
        F(field),
        Value(f"%{escaped_term}%"),
        arg_joiner=" ILIKE ",
        template="(%(expressions)s)",
        output_field=BooleanField(),
    )


def _words_query(term_text):
    """
    Each whitespace-separated part of term_text as a whole word, and the last
    also as the beginning of one. Postgres splits each part into words the
    way it splits the indexed values.
    """
    parts = [
        "'" + part.replace("\\", "\\\\").replace("'", "''") + "'"
        for part in term_text.split()
    ]
    if parts:
        parts[-1] += ":*"
    return SearchQuery(
        " & ".join(parts), search_type="raw", config="arches_search_words"
    )


def build_term_match_filter(term_text):
    """
    Q object matching TermSearch rows holding each word of term_text, the last
    possibly as the beginning of a longer word, in any language, ignoring case
    and accents.
    """
    return Q(search_vector=_words_query(term_text))


def build_suggestion_match_filter(term_text):
    """
    As build_term_match_filter, or containing term_text as a substring, so a
    partly typed word still finds suggestions.
    """
    return build_term_match_filter(term_text) | Q(_contains_ignoring_case(term_text))


def build_label_match_filter(queryset, field, term_text):
    return queryset.annotate(
        label_search_vector=SearchVector(field, config="arches_search_words")
    ).filter(
        Q(label_search_vector=_words_query(term_text))
        | Q(_contains_ignoring_case(term_text, field))
    )


def _direct_match_rows(term, readable_nodes):
    if isinstance(term, str):
        term = {"text": term}
    datatype = term.get("datatype")
    if term.get("id"):
        return readable_nodes.exclude_unreadable_rows(
            UUIDSearch.objects.filter(
                value__in=expand_hierarchy(datatype, NARROWER_OR_SELF, [term["id"]])
            )
        )
    rows = TermSearch.objects.filter(build_term_match_filter(term["text"]))
    if datatype is not None:
        rows = rows.filter(datatype=datatype)
    return readable_nodes.exclude_unreadable_rows(rows)


def filter_resources_by_terms(resources, terms, readable_nodes, materialize=True):
    for term in terms:
        direct_match_rows = _direct_match_rows(term, readable_nodes)
        if isinstance(term, dict) and term.get("inverted"):
            resources = resources.filter(
                ~Exists(
                    direct_match_rows.filter(
                        resourceinstanceid=OuterRef("resourceinstanceid")
                    )
                )
            )
        elif not materialize:
            resources = resources.filter(
                resourceinstanceid__in=direct_match_rows.values("resourceinstanceid")
            )
        else:
            matched_ids = ids_to_inline(
                direct_match_rows.order_by().values_list(
                    "resourceinstanceid", flat=True
                )
            )
            if matched_ids is None:
                resources = resources.filter(
                    resourceinstanceid__in=MaterializedSubquery(
                        direct_match_rows.values("resourceinstanceid")
                    )
                )
            elif matched_ids:
                resources = resources.filter(
                    ValueInArray("resourceinstanceid", set(matched_ids), "uuid")
                )
            else:
                resources = resources.none()
    return resources


def get_related_resources_by_terms(terms, target_graphid, readable_nodes, max_hops=2):
    """
    Matches ALL of the given terms, and none of the inverted ones. Each term is
    independently expanded via
    relationship_traversal, then intersected across terms — collapsing all terms into
    one shared seed set before expanding would let different terms qualify a resource
    via different, unrelated hop paths.

    Values of nodes the user cannot read never match.
    """
    if max_hops == 0:
        return filter_resources_by_terms(
            ResourceInstance.objects.filter(graph_id=target_graphid),
            terms,
            readable_nodes,
        )

    result = None
    for term in terms:
        direct_match_ids = _direct_match_rows(term, readable_nodes).values(
            "resourceinstanceid"
        )
        term_matches = expand_matches_via_relationships(
            direct_match_ids, target_graphid, max_hops, readable_nodes
        )
        if isinstance(term, dict) and term.get("inverted"):
            candidate_resources = result
            if candidate_resources is None:
                candidate_resources = ResourceInstance.objects.filter(
                    graph_id=target_graphid
                )
            result = candidate_resources.filter(
                ~Exists(term_matches.filter(resourceinstanceid=OuterRef("pk")))
            )
        elif result is None:
            result = term_matches
        else:
            result = result.filter(resourceinstanceid__in=term_matches)

    if result is None:
        return ResourceInstance.objects.none()
    return result
