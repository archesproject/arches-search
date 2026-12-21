import uuid
from collections import defaultdict
from dataclasses import dataclass, replace

from django.conf import settings
from django.db.models import Count, F, Q
from django.utils.translation import get_language, gettext as _

from arches.app.models.models import GraphModel, ResourceInstance, ResourceXResource
from arches.app.utils.permission_backend import (
    filter_resource_queryset,
    user_can_read_resource,
)
from arches.app.utils.resource_relationship_utils import (
    get_resource_relationship_type_label,
)
from arches.app.utils.betterJSONSerializer import JSONDeserializer
from arches.app.utils.response import JSONErrorResponse, JSONResponse
from arches.app.views.api import APIBase

from arches_search.utils.advanced_search.metadata.resource_names_for_payload import (
    resolve_resource_display_name,
)
from arches_search.utils.readable_nodes import ReadableNodes
from arches_search.utils.search.sorting import SORT_TYPE_PRIMARY_NAME, SortResolver

OUTGOING = "outgoing"
INCOMING = "incoming"

MAX_SELECTED_RESOURCES = 10
# A resource has a row for each kind of relationship it has, which is a few
# dozen at most; more than this is not a request the panel makes
MAX_ROWS_PER_SELECTION = 500
MAX_GRAPH_NODES = 300
MAX_GRAPH_EDGES = 1000
# How far apart two resources may be for a path between them to be found, and
# how many resources the search may visit before it gives up
MAX_PATH_HOPS = 6
MAX_PATH_SEARCH_NODES = 5000
MAX_PATH_RELATIONSHIPS = 100
# How many related resources one page of a summary row lists
DEFAULT_RELATED_RESOURCES_PAGE = 50
MAX_RELATED_RESOURCES_PAGE = 200
MAX_RELATED_RESOURCES_TERM_LENGTH = 200

# What a relationship is described by, wherever one is returned
RELATION_FIELDS = (
    "resourcexid",
    "from_resource_id",
    "to_resource_id",
    "relationshiptype",
    "inverserelationshiptype",
    "notes",
)
# Relationships between resources, not between a resource and, say, a setting
BETWEEN_RESOURCES = {
    "from_resource_graph__isresource": True,
    "to_resource_graph__isresource": True,
}


class RelationshipGraphSummaryAPI(APIBase):
    """Summarize the relationships of one resource, grouped by direction,
    relationship type, and the model of the resource on the other end.

    GET /arches_search/api/relationship-graph/summary?resource_id=<uuid>

    Response shape:
    {
        "resource_id": "<uuid>",
        "resource_model": {"id", "name", "color", "icon"},
        "rows": [
            {
                "id": "<direction>|<relationship type id>|<related model id>",
                "direction": "outgoing" | "incoming",
                "relationship_type_id": "...",
                "relationship_type_label": "...",
                "related_model": {"id", "name", "color", "icon"},
                "count": 3
            },
            ...
        ]
    }

    An incoming row is worded from this resource's side, so it carries the
    inverse relationship type, as the resource report does. Counts include
    only relationships the user can read, to resources the user can read.
    """

    def get(self, request):
        try:
            resource_id = uuid.UUID(request.GET.get("resource_id", ""))
        except (TypeError, ValueError):
            return JSONErrorResponse(_("Invalid resource ID"), status=400)

        resource = (
            ResourceInstance.objects.filter(pk=resource_id, graph__isresource=True)
            .select_related("graph")
            .first()
        )
        # A resource the user cannot read looks the same as one that is missing
        if resource is None or not user_can_read_resource(
            request.user, resource=resource
        ):
            return JSONErrorResponse(_("Resource not found"), status=404)

        counts = _count_relationships(
            request.user, ReadableNodes(request.user), resource_id
        )

        relationship_type_labels = _relationship_type_labels({key[1] for key in counts})
        models_by_id = _models_by_id({key[2] for key in counts} | {resource.graph_id})

        rows = []
        for (
            direction,
            relationship_type_id,
            related_graph_id,
        ), count in counts.items():
            rows.append(
                {
                    "id": f"{direction}|{relationship_type_id}|{related_graph_id}",
                    "direction": direction,
                    "relationship_type_id": relationship_type_id,
                    "relationship_type_label": relationship_type_labels[
                        relationship_type_id
                    ],
                    "related_model": models_by_id[related_graph_id],
                    "count": count,
                }
            )
        rows.sort(
            key=lambda row: (
                -row["count"],
                row["relationship_type_label"].lower(),
                row["related_model"]["name"].lower(),
                row["direction"],
            )
        )

        return JSONResponse(
            {
                "resource_id": str(resource_id),
                "resource_model": models_by_id[resource.graph_id],
                "rows": rows,
            }
        )


def _readable_relations(readable_nodes, *conditions, **filters):
    """The relationships matching the filters that were made through nodes the
    user may read."""
    return readable_nodes.exclude_unreadable_relations(
        ResourceXResource.objects.filter(*conditions, **filters)
    )


def _count_relationships(user, readable_nodes, resource_id):
    """Count relationships by (direction, relationship type id, related graph id)."""
    relations = _readable_relations(readable_nodes)
    counts = defaultdict(int)

    outgoing = filter_resource_queryset(
        user,
        relations.filter(
            from_resource_id=resource_id, to_resource_graph__isresource=True
        ),
        resourceinstance_field="to_resource_id",
    )
    for row in (
        outgoing.order_by()
        .values("relationshiptype", "to_resource_graph_id")
        .annotate(count=Count("resourcexid"))
    ):
        key = (OUTGOING, row["relationshiptype"] or "", row["to_resource_graph_id"])
        counts[key] += row["count"]

    # A relationship to itself is counted once, as outgoing
    incoming = filter_resource_queryset(
        user,
        relations.filter(
            to_resource_id=resource_id, from_resource_graph__isresource=True
        ).exclude(from_resource_id=resource_id),
        resourceinstance_field="from_resource_id",
    )
    for row in (
        incoming.order_by()
        .values("relationshiptype", "inverserelationshiptype", "from_resource_graph_id")
        .annotate(count=Count("resourcexid"))
    ):
        # Without an inverse type, fall back to the forward one, as core does
        relationship_type_id = (
            row["inverserelationshiptype"] or row["relationshiptype"] or ""
        )
        key = (INCOMING, relationship_type_id, row["from_resource_graph_id"])
        counts[key] += row["count"]

    return counts


def _relationship_type_labels(relationship_type_ids):
    """Map each relationship type id to a display label. A type with no
    preferred label is shown as its raw value, trimmed to the last segment
    when that value is a URL."""
    preferred_labels = get_resource_relationship_type_label(relationship_type_ids)

    labels = {}
    for relationship_type_id in relationship_type_ids:
        label = preferred_labels.get(relationship_type_id) or relationship_type_id
        if label.startswith("http"):
            label = label.rsplit("/")[-1]
        labels[relationship_type_id] = label
    return labels


def _models_by_id(graph_ids):
    return {
        graph.pk: {
            "id": str(graph.pk),
            "name": str(graph.name),
            "color": graph.color,
            "icon": graph.iconclass,
        }
        for graph in GraphModel.objects.filter(pk__in=graph_ids)
    }


class RelationshipGraphAPI(APIBase):
    """The resources and relationships to draw, for the summary rows the user
    has selected on one or more resources.

    POST /arches_search/api/relationship-graph/graph

    Request body:
    {
        "selections": [
            {"resource_id": "<uuid>", "row_ids": ["<summary row id>", ...]},
            ...
        ],
        "path_relationship_ids": ["<resourcexid>", ...]   (optional)
    }

    A row id is the id the summary endpoint gave the row. The graph holds each
    selected resource, plus the resources on the far end of the relationships
    its selected rows stand for. A resource with no selected rows is still
    drawn, on its own. The relationships of a path, as the path endpoint gave
    them, are always drawn too, with the resources they join, and are flagged
    `on_path`.

    Response shape:
    {
        "nodes": [
            {
                "id": "<uuid>",
                "name": "...",
                "model": {"id", "name", "color", "icon"},
                "is_seed": true,
                "related_count": 12,
                "on_path": false
            },
            ...
        ],
        "edges": [
            {
                "id": "<resourcexid>",
                "source": "<uuid>",
                "target": "<uuid>",
                "relationship_type_id": "...",
                "relationship_type_label": "...",
                "inverse_relationship_type_id": "...",
                "inverse_relationship_type_label": "...",
                "notes": "...",
                "on_path": false
            },
            ...
        ],
        "truncated": false,
        "node_limit": 300,
        "edge_limit": 1000
    }

    The inverse relationship type, which names the relationship from the
    target's side, and the notes are empty when none were recorded. The graph
    stops at either the node or edge limit and says so with `truncated`.
    Only readable resources and relationships are included.
    """

    def post(self, request):
        try:
            body = JSONDeserializer().deserialize(request.body)
            selections = _parse_selections(body)
            path_relationship_ids = _parse_path_relationship_ids(body)
        except ValueError:
            return JSONErrorResponse(_("Invalid selection"), status=400)

        seed_ids = [resource_id for resource_id, _rows in selections]
        seeds = ResourceInstance.objects.filter(pk__in=seed_ids, graph__isresource=True)
        if len(seeds) != len(seed_ids) or not all(
            user_can_read_resource(request.user, resource=seed) for seed in seeds
        ):
            return JSONErrorResponse(_("Resource not found"), status=404)

        readable_nodes = ReadableNodes(request.user)
        path_relations = _readable_relations_by_id(
            request.user, readable_nodes, path_relationship_ids
        )
        if len(path_relations) != len(set(path_relationship_ids)):
            return JSONErrorResponse(_("Relationship not found"), status=404)
        path_node_ids = {
            end
            for relation in path_relations.values()
            for end in (relation["from_resource_id"], relation["to_resource_id"])
        }

        relations_by_id = _selected_relations(request.user, readable_nodes, selections)

        node_ids = set(seed_ids) | path_node_ids
        # Reserve space for the explicit path, even when a selection hits a cap.
        relations = list(path_relations.values())
        truncated = len(relations_by_id) > MAX_GRAPH_EDGES
        for relation in sorted(
            relations_by_id.values(), key=lambda row: str(row["resourcexid"])
        ):
            if relation["resourcexid"] in path_relations:
                continue
            ends = {relation["from_resource_id"], relation["to_resource_id"]}
            if (
                len(node_ids | ends) > MAX_GRAPH_NODES
                or len(relations) >= MAX_GRAPH_EDGES
            ):
                truncated = True
                continue
            node_ids |= ends
            relations.append(relation)

        relationship_type_labels = _relationship_type_labels(
            {
                relationship_type or ""
                for relation in relations
                for relationship_type in (
                    relation["relationshiptype"],
                    relation["inverserelationshiptype"],
                )
            }
        )
        related_counts = _related_counts(request.user, readable_nodes, node_ids)
        resources = ResourceInstance.objects.filter(pk__in=node_ids).only(
            "graph_id", "descriptors", "name"
        )
        models_by_id = _models_by_id({resource.graph_id for resource in resources})

        return JSONResponse(
            {
                "nodes": [
                    {
                        "id": str(resource.pk),
                        "name": _display_name(resource),
                        "model": models_by_id[resource.graph_id],
                        "is_seed": resource.pk in seed_ids,
                        "related_count": related_counts[resource.pk],
                        "on_path": resource.pk in path_node_ids,
                    }
                    for resource in resources
                ],
                "edges": [
                    {
                        "id": str(relation["resourcexid"]),
                        "source": str(relation["from_resource_id"]),
                        "target": str(relation["to_resource_id"]),
                        "relationship_type_id": relation["relationshiptype"] or "",
                        "relationship_type_label": relationship_type_labels[
                            relation["relationshiptype"] or ""
                        ],
                        "inverse_relationship_type_id": (
                            relation["inverserelationshiptype"] or ""
                        ),
                        "inverse_relationship_type_label": relationship_type_labels[
                            relation["inverserelationshiptype"] or ""
                        ],
                        "notes": relation["notes"] or "",
                        "on_path": relation["resourcexid"] in path_relations,
                    }
                    for relation in relations
                ],
                "truncated": truncated,
                "node_limit": MAX_GRAPH_NODES,
                "edge_limit": MAX_GRAPH_EDGES,
            }
        )


def _parse_selections(body):
    """Read the request body as a list of (resource id, [(direction,
    relationship type id, related graph id), ...]). Raises ValueError for
    anything that is not shaped like that."""
    selections = body.get("selections") if isinstance(body, dict) else None
    if (
        not isinstance(selections, list)
        or not 0 < len(selections) <= MAX_SELECTED_RESOURCES
    ):
        raise ValueError("selections")

    parsed = {}
    for selection in selections:
        if (
            not isinstance(selection, dict)
            or not isinstance(selection.get("row_ids"), list)
            or len(selection["row_ids"]) > MAX_ROWS_PER_SELECTION
        ):
            raise ValueError("selection")
        resource_id = uuid.UUID(str(selection.get("resource_id")))
        parsed[resource_id] = [_parse_row_id(row_id) for row_id in selection["row_ids"]]
    return list(parsed.items())


def _parse_path_relationship_ids(body):
    """The ids of the relationships of the shortest paths, or none. Raises
    ValueError for anything that is not a short list of ids."""
    relationship_ids = body.get("path_relationship_ids", [])
    if (
        not isinstance(relationship_ids, list)
        or len(relationship_ids) > MAX_PATH_RELATIONSHIPS
    ):
        raise ValueError("path_relationship_ids")
    return [uuid.UUID(str(relationship_id)) for relationship_id in relationship_ids]


def _parse_row_id(row_id):
    """Split a summary row id, "<direction>|<relationship type id>|<graph id>".
    The type id may itself contain "|", the graph id never does."""
    if not isinstance(row_id, str):
        raise ValueError("row id")
    direction, _separator, rest = row_id.partition("|")
    relationship_type_id, separator, graph_id = rest.rpartition("|")
    if direction not in (OUTGOING, INCOMING) or not separator:
        raise ValueError("row id")
    return direction, relationship_type_id, uuid.UUID(graph_id)


def _is_blank(field):
    return Q(**{f"{field}__isnull": True}) | Q(**{field: ""})


def _outgoing_row_filter(relationship_type_id, graph_id):
    if relationship_type_id:
        type_filter = Q(relationshiptype=relationship_type_id)
    else:
        type_filter = _is_blank("relationshiptype")
    return type_filter & Q(to_resource_graph_id=graph_id)


def _incoming_row_filter(relationship_type_id, graph_id):
    # An incoming row is worded from the resource's side, so it is the inverse
    # type, or the forward one when no inverse was recorded
    if relationship_type_id:
        type_filter = Q(inverserelationshiptype=relationship_type_id) | (
            _is_blank("inverserelationshiptype")
            & Q(relationshiptype=relationship_type_id)
        )
    else:
        type_filter = _is_blank("inverserelationshiptype") & _is_blank(
            "relationshiptype"
        )
    return type_filter & Q(from_resource_graph_id=graph_id)


def _row_relations(user, readable_nodes, resource_id, row):
    """The relationships one summary row of a resource counted, and the name a
    resource on their far end reaches them by. Filters as the summary does."""
    direction, relationship_type_id, graph_id = row
    relations = _readable_relations(readable_nodes)
    if direction == OUTGOING:
        relations = relations.filter(
            _outgoing_row_filter(relationship_type_id, graph_id),
            from_resource_id=resource_id,
            to_resource_graph__isresource=True,
        )
        far_field, reverse_relation = "to_resource_id", "to_resxres"
    else:
        relations = relations.filter(
            _incoming_row_filter(relationship_type_id, graph_id),
            to_resource_id=resource_id,
            from_resource_graph__isresource=True,
        ).exclude(from_resource_id=resource_id)
        far_field, reverse_relation = "from_resource_id", "from_resxres"
    return (
        filter_resource_queryset(user, relations, resourceinstance_field=far_field),
        reverse_relation,
    )


class RelationshipGraphRelatedResourcesAPI(APIBase):
    """The resources behind one summary row, a page at a time, sorted as the
    search results' primary name sort sorts them.

    GET /arches_search/api/relationship-graph/related-resources
        ?resource_id=<uuid>&row_id=<summary row id>&offset=0&limit=50&term=<text>

    Response shape:
    {
        "resources": [
            {
                "relationship_id": "<resourcexid>",
                "resource_id": "<uuid>",
                "name": "..."
            },
            ...
        ],
        "next_offset": 50 | null
    }

    The row already names the relationship, so each resource does not.
    `next_offset` is null on the last page. A resource appears once for each
    relationship, and only readable relationships to readable resources are
    listed, so without a term the resources add up to the row's count. A term
    keeps the resources whose name, in the current or the default language,
    contains it, ignoring case.
    """

    def get(self, request):
        try:
            resource_id = uuid.UUID(request.GET.get("resource_id", ""))
            row = _parse_row_id(request.GET.get("row_id"))
            offset = int(request.GET.get("offset", 0))
            limit = int(request.GET.get("limit", DEFAULT_RELATED_RESOURCES_PAGE))
        except (TypeError, ValueError):
            return JSONErrorResponse(_("Invalid request"), status=400)
        term = request.GET.get("term", "").strip()
        if (
            offset < 0
            or not 0 < limit <= MAX_RELATED_RESOURCES_PAGE
            or len(term) > MAX_RELATED_RESOURCES_TERM_LENGTH
        ):
            return JSONErrorResponse(_("Invalid request"), status=400)

        resource = ResourceInstance.objects.filter(
            pk=resource_id, graph__isresource=True
        ).first()
        # A resource the user cannot read looks the same as one that is missing
        if resource is None or not user_can_read_resource(
            request.user, resource=resource
        ):
            return JSONErrorResponse(_("Resource not found"), status=404)

        relations, reverse_relation = _row_relations(
            request.user, ReadableNodes(request.user), resource_id, row
        )
        # The far-end resources, joined once to each of the row's relationships,
        # so the search's own sort can order them
        resources = ResourceInstance.objects.filter(
            **{f"{reverse_relation}__in": relations}
        ).annotate(relationship_id=F(f"{reverse_relation}__resourcexid"))
        if term:
            resources = resources.filter(_name_contains(term))
        # A resource related twice ties on its id, so the relationship breaks it
        ordered = SortResolver([{"type": SORT_TYPE_PRIMARY_NAME}]).apply(
            resources, tie_breakers=[F("relationship_id").asc()]
        )
        page = list(ordered.only("descriptors", "name")[offset : offset + limit + 1])
        has_more = len(page) > limit
        page = page[:limit]

        return JSONResponse(
            {
                "resources": [
                    {
                        "relationship_id": str(resource.relationship_id),
                        "resource_id": str(resource.pk),
                        "name": _display_name(resource),
                    }
                    for resource in page
                ],
                "next_offset": offset + limit if has_more else None,
            }
        )


def _name_contains(term):
    """Whether a resource's name, as shown in the current or the default
    language, contains the term, ignoring case."""
    condition = Q()
    for language in {get_language() or settings.LANGUAGE_CODE, settings.LANGUAGE_CODE}:
        condition |= Q(**{f"descriptors__{language}__name__icontains": term})
    return condition


def _selected_relations(user, readable_nodes, selections):
    """The relationships that the selected summary rows stand for, as
    {resourcexid: {resourcexid, from_resource_id, to_resource_id,
    relationshiptype, inverserelationshiptype, notes}}. Mirrors how the summary groups relationships, so a
    row selects exactly the relationships it counted."""
    outgoing_rows = Q()
    incoming_rows = Q()
    for resource_id, rows in selections:
        for direction, relationship_type_id, graph_id in rows:
            if direction == OUTGOING:
                outgoing_rows |= Q(from_resource_id=resource_id) & _outgoing_row_filter(
                    relationship_type_id, graph_id
                )
            else:
                incoming_rows |= Q(to_resource_id=resource_id) & _incoming_row_filter(
                    relationship_type_id, graph_id
                )

    relations = _readable_relations(readable_nodes)
    querysets = []
    if outgoing_rows:
        querysets.append(
            filter_resource_queryset(
                user,
                relations.filter(
                    outgoing_rows,
                    to_resource_graph__isresource=True,
                ),
                resourceinstance_field="to_resource_id",
            )
        )
    if incoming_rows:
        querysets.append(
            filter_resource_queryset(
                user,
                relations.filter(
                    incoming_rows,
                    from_resource_graph__isresource=True,
                ).exclude(from_resource_id=F("to_resource_id")),
                resourceinstance_field="from_resource_id",
            )
        )

    if not querysets:
        return {}
    projected = [queryset.order_by().values(*RELATION_FIELDS) for queryset in querysets]
    relations = (
        projected[0].union(*projected[1:]) if len(projected) > 1 else projected[0]
    )
    return {
        relation["resourcexid"]: relation
        for relation in relations.order_by("resourcexid")[: MAX_GRAPH_EDGES + 1]
    }


def _related_counts(user, readable_nodes, resource_ids):
    """How many readable relationships each resource has, to readable
    resources, in either direction. A relationship to itself counts once."""
    relations = _readable_relations(readable_nodes, **BETWEEN_RESOURCES)
    counts = defaultdict(int)

    outgoing = filter_resource_queryset(
        user,
        relations.filter(from_resource_id__in=resource_ids),
        resourceinstance_field="to_resource_id",
    )
    for row in (
        outgoing.order_by()
        .values("from_resource_id")
        .annotate(count=Count("resourcexid"))
    ):
        counts[row["from_resource_id"]] += row["count"]

    incoming = filter_resource_queryset(
        user,
        relations.filter(to_resource_id__in=resource_ids).exclude(
            from_resource_id=F("to_resource_id")
        ),
        resourceinstance_field="from_resource_id",
    )
    for row in (
        incoming.order_by()
        .values("to_resource_id")
        .annotate(count=Count("resourcexid"))
    ):
        counts[row["to_resource_id"]] += row["count"]

    return counts


def _display_name(resource):
    return resolve_resource_display_name(
        resource.descriptors,
        resource.name,
        get_language() or settings.LANGUAGE_CODE,
        settings.LANGUAGE_CODE,
    ) or str(resource.pk)


def _readable_relations_by_id(user, readable_nodes, relationship_ids):
    """The given relationships the user may read, between resources the user
    may read, as {resourcexid: {resourcexid, from_resource_id, to_resource_id,
    relationshiptype, inverserelationshiptype, notes}}."""
    relations = _readable_relations(
        readable_nodes, pk__in=relationship_ids, **BETWEEN_RESOURCES
    )
    for resource_field in ("from_resource_id", "to_resource_id"):
        relations = filter_resource_queryset(
            user, relations, resourceinstance_field=resource_field
        )
    return {
        relation["resourcexid"]: relation
        for relation in relations.order_by().values(*RELATION_FIELDS)
    }


class RelationshipGraphPathAPI(APIBase):
    """How two resources are related: the relationships between them, and the
    shortest chains of relationships that link them, if there are any.

    GET /arches_search/api/relationship-graph/path?from=<uuid>&to=<uuid>

    Response shape:
    {
        "from_resource_id": "<uuid>",
        "to_resource_id": "<uuid>",
        "direct_relationships": [
            {
                "id": "<resourcexid>",
                "direction": "outgoing" | "incoming",
                "relationship_type_id": "...",
                "relationship_type_label": "...",
                "is_reversed": false
            },
            ...
        ],
        "hops": 2,
        "path_count": 3,
        "relationship_ids": ["<resourcexid>", ...],
        "paths_truncated": false,
        "max_hops": 6,
        "limit_reached": false
    }

    A direct relationship is worded from the `from` resource's side, as a
    summary row is, except where it points the other way and has no inverse
    recorded: its type then only reads from the `to` resource's side, so it
    keeps that wording and `is_reversed` says so. `hops` is the number of relationships in a shortest
    chain, ignoring which way each points; `path_count` is how many chains
    are that short, and `relationship_ids` holds every relationship on any
    of them, in no particular order. When they would hold more than
    MAX_PATH_RELATIONSHIPS, only some whole chains are kept and
    `paths_truncated` says so. `hops` is null, and there are no chains, when
    none of at most `max_hops` was found; `limit_reached` says the search
    gave up on the number of resources it had to visit rather than on the
    distance. Only readable resources and relationships are followed.
    """

    def get(self, request):
        try:
            from_id = uuid.UUID(request.GET.get("from", ""))
            to_id = uuid.UUID(request.GET.get("to", ""))
        except (TypeError, ValueError):
            return JSONErrorResponse(_("Invalid resource ID"), status=400)
        if from_id == to_id:
            return JSONErrorResponse(_("Choose two different resources"), status=400)

        resources = ResourceInstance.objects.filter(
            pk__in=(from_id, to_id), graph__isresource=True
        )
        if len(resources) != 2 or not all(
            user_can_read_resource(request.user, resource=resource)
            for resource in resources
        ):
            return JSONErrorResponse(_("Resource not found"), status=404)

        readable_nodes = ReadableNodes(request.user)
        paths = _shortest_path(request.user, readable_nodes, from_id, to_id)

        direct_relationships, direct_truncated = _direct_relationships(
            readable_nodes, from_id, to_id
        )
        return JSONResponse(
            {
                "from_resource_id": str(from_id),
                "to_resource_id": str(to_id),
                "direct_relationships": direct_relationships,
                "direct_relationships_truncated": direct_truncated,
                "hops": paths.hops,
                "path_count": paths.path_count,
                "relationship_ids": [
                    str(relationship_id) for relationship_id in paths.relationship_ids
                ],
                "paths_truncated": paths.truncated,
                "max_hops": MAX_PATH_HOPS,
                "limit_reached": paths.limit_reached,
            }
        )


def _direct_relationships(readable_nodes, from_id, to_id):
    relations = _readable_relations(
        readable_nodes,
        Q(from_resource_id=from_id, to_resource_id=to_id)
        | Q(from_resource_id=to_id, to_resource_id=from_id),
    )
    rows = list(
        relations.order_by("resourcexid").values(
            "resourcexid",
            "from_resource_id",
            "relationshiptype",
            "inverserelationshiptype",
        )[: MAX_GRAPH_EDGES + 1]
    )
    truncated = len(rows) > MAX_GRAPH_EDGES
    rows = rows[:MAX_GRAPH_EDGES]

    direct_relationships = []
    for row in rows:
        is_outgoing = row["from_resource_id"] == from_id
        # An incoming relationship with a type but no inverse can only be
        # worded the way it was recorded, from the `to` resource's side
        is_reversed = (
            not is_outgoing
            and not row["inverserelationshiptype"]
            and bool(row["relationshiptype"])
        )
        relationship_type_id = (
            row["relationshiptype"]
            if is_outgoing or is_reversed
            else row["inverserelationshiptype"]
        ) or ""
        direct_relationships.append(
            {
                "id": str(row["resourcexid"]),
                "direction": OUTGOING if is_outgoing else INCOMING,
                "relationship_type_id": relationship_type_id,
                "is_reversed": is_reversed,
            }
        )

    labels = _relationship_type_labels(
        {relationship["relationship_type_id"] for relationship in direct_relationships}
    )
    for relationship in direct_relationships:
        relationship["relationship_type_label"] = labels[
            relationship["relationship_type_id"]
        ]
    return (
        sorted(
            direct_relationships,
            key=lambda relationship: (
                relationship["relationship_type_label"].lower(),
                relationship["direction"],
            ),
        ),
        truncated,
    )


class _SearchSide:
    """One end of a search for the shortest chains between two resources. It
    knows how far each resource it has reached is from its start, and every
    relationship that reached it from one step closer."""

    def __init__(self, start):
        self.depth = 0
        self.depths = {start: 0}
        self.previous = {}
        self.frontier = {start}

    def expand(self, user, relations, other_depths, row_budget):
        """Reach every resource one relationship further, in either direction.
        Returns those the other end of the search had already reached."""
        reached = defaultdict(list)
        for near, far in (
            ("from_resource_id", "to_resource_id"),
            ("to_resource_id", "from_resource_id"),
        ):
            rows = filter_resource_queryset(
                user,
                relations.filter(**{f"{near}__in": self.frontier}).exclude(
                    from_resource_id=F("to_resource_id")
                ),
                resourceinstance_field=far,
            )
            rows = list(
                rows.order_by("resourcexid").values("resourcexid", near, far)[
                    : row_budget + 1
                ]
            )
            if len(rows) > row_budget:
                return [], True
            row_budget -= len(rows)
            for row in rows:
                if row[far] not in self.depths:
                    reached[row[far]].append((row[near], row["resourcexid"]))

        self.depth += 1
        for resource_id, steps in reached.items():
            self.depths[resource_id] = self.depth
            self.previous[resource_id] = steps
        self.frontier = set(reached)
        return [
            resource_id for resource_id in reached if resource_id in other_depths
        ], False

    def relationships_to(self, resource_ids):
        """Every relationship on any shortest chain from the start to the
        given resources, which this side reached."""
        relationship_ids = set()
        pending = list(resource_ids)
        seen = set(pending)
        while pending:
            for previous_id, relationship_id in self.previous.get(pending.pop(), ()):
                relationship_ids.add(relationship_id)
                if previous_id not in seen:
                    seen.add(previous_id)
                    pending.append(previous_id)
        return relationship_ids

    def one_chain_to(self, resource_id):
        """The relationships of a single shortest chain from the start to a
        resource this side reached."""
        relationship_ids = set()
        while resource_id in self.previous:
            resource_id, relationship_id = self.previous[resource_id][0]
            relationship_ids.add(relationship_id)
        return relationship_ids

    def chain_counts(self):
        """How many shortest chains lead from the start to each resource."""
        counts = {}
        # Resources were reached nearest first, so their predecessors are
        # counted before them; only the start has none
        for resource_id in self.depths:
            counts[resource_id] = (
                sum(
                    counts[previous_id]
                    for previous_id, _relationship_id in self.previous.get(
                        resource_id, ()
                    )
                )
                or 1
            )
        return counts


@dataclass(frozen=True)
class ShortestPaths:
    relationship_ids: list
    hops: int | None
    path_count: int
    # Some chains were left out to stay within MAX_PATH_RELATIONSHIPS
    truncated: bool
    # The search gave up on its size rather than on the distance
    limit_reached: bool


NO_PATHS = ShortestPaths([], None, 0, False, False)


def _shortest_path(user, readable_nodes, from_id, to_id):
    """Search outward from both resources at once, always widening the end
    with fewer resources to look at, until the two meet. Because the ends
    only ever grow by whole steps, every resource where they first meet lies
    on a shortest chain, and together they hold all of them.

    Returns the relationships on every shortest chain, the chains' length,
    how many there are, whether some relationships were left out to stay
    within MAX_PATH_RELATIONSHIPS, and whether the search gave up on its
    size. There are no relationships when no chain was found."""
    relations = _readable_relations(readable_nodes, **BETWEEN_RESOURCES)
    from_side = _SearchSide(from_id)
    to_side = _SearchSide(to_id)

    while from_side.depth + to_side.depth < MAX_PATH_HOPS:
        if len(from_side.frontier) <= len(to_side.frontier):
            side, other = from_side, to_side
        else:
            side, other = to_side, from_side
        if not side.frontier:
            return NO_PATHS

        remaining = MAX_PATH_SEARCH_NODES - len(from_side.depths) - len(to_side.depths)
        meeting_ids, limit_reached = side.expand(
            user, relations, other.depths, remaining
        )
        if limit_reached:
            return replace(NO_PATHS, limit_reached=True)
        if meeting_ids:
            return _paths_through(from_side, to_side, sorted(meeting_ids, key=str))
        if len(from_side.depths) + len(to_side.depths) > MAX_PATH_SEARCH_NODES:
            return replace(NO_PATHS, limit_reached=True)
    return NO_PATHS


def _paths_through(from_side, to_side, meeting_ids):
    """The shortest chains through the resources where the two ends of the
    search met. When they hold too many relationships, a meeting resource's
    chains are kept or left out whole, so what is kept is always made of
    complete chains."""
    relationship_ids = from_side.relationships_to(
        meeting_ids
    ) | to_side.relationships_to(meeting_ids)
    truncated = len(relationship_ids) > MAX_PATH_RELATIONSHIPS
    if truncated:
        relationship_ids = set()
        for meeting_id in meeting_ids:
            through = from_side.relationships_to(
                [meeting_id]
            ) | to_side.relationships_to([meeting_id])
            if len(relationship_ids | through) <= MAX_PATH_RELATIONSHIPS:
                relationship_ids |= through
            elif not relationship_ids:
                # Too many even for one meeting resource: keep a single chain
                relationship_ids = from_side.one_chain_to(
                    meeting_id
                ) | to_side.one_chain_to(meeting_id)

    from_counts = from_side.chain_counts()
    to_counts = to_side.chain_counts()
    first_meeting_id = meeting_ids[0]
    return ShortestPaths(
        relationship_ids=sorted(relationship_ids, key=str),
        hops=from_side.depths[first_meeting_id] + to_side.depths[first_meeting_id],
        path_count=sum(
            from_counts[meeting_id] * to_counts[meeting_id]
            for meeting_id in meeting_ids
        ),
        truncated=truncated,
        limit_reached=False,
    )
