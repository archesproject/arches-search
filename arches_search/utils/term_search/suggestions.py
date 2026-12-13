from itertools import islice

from django.contrib.postgres.expressions import ArraySubquery
from django.core.exceptions import EmptyResultSet
from django.db import connection
from django.db.models import OuterRef, Q, Subquery
from django.db.models.functions import Collate
from django.db.models.lookups import Exact

from arches.app.models.models import GraphModel
from arches.app.utils import permission_backend
from arches_search.indexing.indexing_factory import IndexingFactory
from arches_search.models.models import TermSearch, TermValue, UUIDSearch
from arches_search.utils.readable_nodes import ReadableNodes
from arches_search.utils.sql_expressions import ValueInArray, value_prefix
from arches_search.utils.term_search.matching import build_suggestion_match_filter

# Matches are bucketed (vocabulary values vs everything else) so a flood of
# incidental term matches can't crowd the one matching vocabulary row out of
# MAX_RESULTS before the scan reaches it.
MAX_RESULTS = 100
MIN_QUERY_LENGTH = 3
# Rows read for each value before asking which of them the user may see.
SAMPLED_ROWS = 20


def _rows_holding_value(readable_nodes):
    """TermSearch rows of readable nodes holding the outer TermValue's value."""
    return readable_nodes.exclude_unreadable_rows(
        TermSearch.objects.annotate(value_prefix=value_prefix("value")).filter(
            # In the index's collation, as a plain = can pick the trigram index.
            Exact(
                Collate("value", "und-x-icu"),
                Collate(OuterRef("value"), "und-x-icu"),
            ),
            value_prefix=value_prefix(OuterRef("value")),
            datatype=OuterRef("datatype"),
        )
    )


def _visible_row_ids(user, row_ids):
    return set(
        permission_backend.filter_resource_queryset(
            user, TermSearch.objects.filter(ValueInArray("id", row_ids, "integer"))
        ).values_list("pk", flat=True)
    )


def _first_rows(value_ids, rows_holding_value, sample_size):
    return dict(
        TermValue.objects.filter(pk__in=value_ids)
        .annotate(
            rows=ArraySubquery(
                rows_holding_value.order_by("pk").values("pk")[:sample_size]
            )
        )
        .values_list("pk", "rows")
    )


def _visible_rows_past_the_first(value_ids, user, readable_nodes):
    """
    A row the user may see for each value that has one, checking a sample of
    each value's rows at once and only then each remaining value on its own.
    """
    if not value_ids:
        return {}
    rows_holding_value = _rows_holding_value(readable_nodes)
    sampled_rows = _first_rows(value_ids, rows_holding_value, SAMPLED_ROWS)
    visible_row_ids = _visible_row_ids(
        user, [row_id for rows in sampled_rows.values() for row_id in rows]
    )
    row_by_value = {}
    unsettled_value_ids = []
    for value_id, rows in sampled_rows.items():
        row_id = next((row_id for row_id in rows if row_id in visible_row_ids), None)
        if row_id is not None:
            row_by_value[value_id] = row_id
        elif len(rows) == SAMPLED_ROWS:
            unsettled_value_ids.append(value_id)
    if unsettled_value_ids:
        visible_rows = permission_backend.filter_resource_queryset(
            user, rows_holding_value
        )
        row_by_value.update(
            TermValue.objects.filter(pk__in=unsettled_value_ids)
            .annotate(
                first_visible_row=Subquery(visible_rows.order_by("pk").values("pk")[:1])
            )
            .filter(first_visible_row__isnull=False)
            .values_list("pk", "first_visible_row")
        )
    return row_by_value


def _matching_value_ids(query, vocabulary_datatypes):
    """
    The ids of the values matching query, in alphabetical order. The matches
    are collected first and then sorted, rather than read by walking the
    alphabetical index, whose cost depends on how the table happens to be stored.
    """
    matches = (
        TermValue.objects.filter(
            build_suggestion_match_filter(query) & ~Q(datatype__in=vocabulary_datatypes)
        )
        .annotate(value_prefix=value_prefix("value"))
        .values("pk", "value_prefix", "value", "datatype")
    )
    sql, params = matches.query.sql_with_params()
    offset, batch_size = 0, 1000
    while True:
        with connection.cursor() as cursor:
            cursor.execute(
                f"WITH matches AS MATERIALIZED ({sql}) SELECT pk FROM matches "
                "ORDER BY value_prefix, value, datatype OFFSET %s LIMIT %s",
                [*params, offset, batch_size],
            )
            value_ids = [row[0] for row in cursor.fetchall()]
        yield from value_ids
        if len(value_ids) < batch_size:
            return
        offset += batch_size


def _find_record_row_ids(query, vocabulary_datatypes, user, readable_nodes, limit):
    """
    The first `limit` record values matching query that the user may see, in
    alphabetical order, each as the id of one of the user's rows holding it. None
    when the user can see too few of them for this to beat _find_distinct_match_ids.
    """
    matching_value_ids = _matching_value_ids(query, vocabulary_datatypes)
    rows_holding_value = _rows_holding_value(readable_nodes)
    row_ids = []
    offset, window = 0, max(limit // 4, 1)
    while len(row_ids) < limit:
        value_ids = list(islice(matching_value_ids, window))
        first_row_by_value = {
            value_id: rows[0]
            for value_id, rows in _first_rows(value_ids, rows_holding_value, 1).items()
            if rows
        }
        visible_row_ids = _visible_row_ids(user, list(first_row_by_value.values()))
        # A user who sees few values is served faster from their own resources.
        if offset == 0 and 2 * len(visible_row_ids) < len(first_row_by_value):
            return None

        row_by_value = {
            value_id: row_id
            for value_id, row_id in first_row_by_value.items()
            if row_id in visible_row_ids
        }
        row_by_value.update(
            _visible_rows_past_the_first(
                [
                    value_id
                    for value_id in first_row_by_value
                    if value_id not in row_by_value
                ],
                user,
                readable_nodes,
            )
        )
        row_ids += [
            row_by_value[value_id] for value_id in value_ids if value_id in row_by_value
        ]
        if len(value_ids) < window:
            break
        offset += window
        window *= 2

    return row_ids[:limit]


def _find_distinct_match_ids(term_filter, user, readable_nodes, limit):
    """
    The ids of the first `limit` distinct (value, datatype) rows matching
    term_filter that the user may see, in alphabetical order.
    """
    visible_rows = (
        permission_backend.filter_resource_queryset(
            user,
            readable_nodes.exclude_unreadable_rows(
                TermSearch.objects.filter(term_filter)
            ),
        )
        .annotate(value_prefix=value_prefix("value"))
        .values("id", "value_prefix", "value", "datatype")
    )
    try:
        sql, params = visible_rows.query.sql_with_params()
    except EmptyResultSet:
        return []
    with connection.cursor() as cursor:
        cursor.execute(
            f"WITH visible AS MATERIALIZED ({sql}) "
            "SELECT DISTINCT ON (value_prefix, value, datatype) id FROM visible "
            "ORDER BY value_prefix, value, datatype, id LIMIT %s",
            [*params, limit],
        )
        return [row_id for (row_id,) in cursor.fetchall()]


def _used_items(datatype, matching_items, user, readable_nodes):
    visible_usage = permission_backend.filter_resource_queryset(
        user,
        readable_nodes.exclude_unreadable_rows(
            UUIDSearch.objects.filter(datatype=datatype, value=OuterRef("item_id"))
        ),
    )
    candidates = (
        matching_items.annotate(first_usage=Subquery(visible_usage.values("pk")[:1]))
        .filter(first_usage__isnull=False)
        .order_by("-preferred", "label", "item_id")
        .values_list("item_id", "label")
    )
    label_by_item = {}
    for item_id, label in candidates:
        label_by_item.setdefault(item_id, label)
    return sorted(label_by_item.items(), key=lambda item: (item[1], str(item[0])))


def _vocabulary_items(query, vocabulary_datatypes, user, readable_nodes):
    used_items = []
    searchable_items = []
    for datatype in vocabulary_datatypes:
        indexer = IndexingFactory().get_indexing_class(datatype)
        matching_items = indexer.matching_items(query)
        if matching_items is not None:
            used_items += [
                (item_id, datatype, label)
                for item_id, label in _used_items(
                    datatype, matching_items, user, readable_nodes
                )
            ]
        searchable_items += [
            (item_id, datatype, label)
            for item_id, label in indexer.searchable_items(query, MAX_RESULTS)
        ]

    items_by_id = {}
    for item_id, datatype, label in used_items + searchable_items:
        items_by_id.setdefault(item_id, (item_id, datatype, label))
    return list(items_by_id.values())[:MAX_RESULTS]


def _item_paths(vocabulary_items, language_code):
    item_ids_by_datatype = {}
    for item_id, datatype, _label in vocabulary_items:
        item_ids_by_datatype.setdefault(datatype, []).append(item_id)

    paths = {}
    for datatype, item_ids in item_ids_by_datatype.items():
        indexer = IndexingFactory().get_indexing_class(datatype)
        paths.update(indexer.item_paths(item_ids, language_code))
    return paths


def build_term_suggestions(query, request):
    query = query.strip()
    if len(query) < MIN_QUERY_LENGTH:
        return []

    readable_nodes = ReadableNodes(request.user)
    vocabulary_datatypes = IndexingFactory().vocabulary_datatypes()
    record_row_ids = _find_record_row_ids(
        query, vocabulary_datatypes, request.user, readable_nodes, MAX_RESULTS
    )
    if record_row_ids is None:
        record_row_ids = _find_distinct_match_ids(
            build_suggestion_match_filter(query)
            & ~Q(datatype__in=vocabulary_datatypes),
            request.user,
            readable_nodes,
            MAX_RESULTS,
        )
    rows_by_id = {
        row["id"]: row
        for row in TermSearch.objects.filter(pk__in=record_row_ids).values(
            "id", "datatype", "value", "resourceinstanceid", "graph_slug"
        )
    }
    record_rows = [rows_by_id[row_id] for row_id in record_row_ids]

    vocabulary_items = _vocabulary_items(
        query, vocabulary_datatypes, request.user, readable_nodes
    )
    paths = _item_paths(vocabulary_items, request.LANGUAGE_CODE)
    suggestions = [
        {
            "id": str(item_id),
            "item_id": str(item_id),
            "controlled_term": True,
            "datatype": datatype,
            "text": label,
            "additional_info": {"path": paths[item_id]} if item_id in paths else {},
            "resourceinstanceid": None,
            "graph_icon": "",
            "graph_name": "",
        }
        for item_id, datatype, label in vocabulary_items
    ]

    graph_slugs = {
        record_row["graph_slug"]
        for record_row in record_rows
        if record_row["graph_slug"]
    }
    graph_info_by_slug = {
        graph["slug"]: {"icon": graph["iconclass"], "name": str(graph["name"])}
        for graph in GraphModel.objects.filter(
            isresource=True, is_active=True, slug__in=graph_slugs
        )
        .exclude(slug="arches_system_settings")
        .values("slug", "iconclass", "name")
    }
    for record_row in record_rows:
        graph_info = graph_info_by_slug.get(record_row["graph_slug"], {})
        suggestions.append(
            {
                "id": record_row["id"],
                "controlled_term": record_row["datatype"] in vocabulary_datatypes,
                "datatype": record_row["datatype"],
                "text": record_row["value"],
                "additional_info": {},
                "resourceinstanceid": record_row["resourceinstanceid"],
                "graph_icon": graph_info.get("icon") or "",
                "graph_name": graph_info.get("name") or "",
            }
        )

    return suggestions
