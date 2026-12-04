"""
Compiles a SearchPayload into the resources it matches.

All the graphs in one query: a graph no advanced search payload addresses is
matched by graph alone, and one a payload addresses by what the payload matches.
The term search, when given, narrows the whole, and so does the caller's
pre_filter.
"""

from functools import cached_property
from typing import Any, Dict, Iterable, List, NamedTuple, Optional

from django.core.exceptions import ValidationError
from django.db.models import BooleanField, Count, F, Func, Q, QuerySet
from django.utils.translation import gettext as _

from arches.app.models.models import GraphModel, ResourceInstance
from arches.app.utils import permission_backend

from arches_search.utils.advanced_search.advanced_search import (
    AdvancedSearchQueryCompiler,
)
from arches_search.utils.advanced_search.registries.facet_registry import FacetRegistry
from arches_search.utils.advanced_search.registries.search_model_registry import (
    SearchModelRegistry,
)
from arches_search.utils.readable_nodes import ReadableNodes
from arches_search.utils.search.types import SearchPayload, SearchResult
from arches_search.utils.term_search.matching import (
    filter_resources_by_terms,
    get_related_resources_by_terms,
)
from arches_search.utils.term_search.relationship_expansion import (
    get_max_allowed_hops,
)

MAX_INLINED_MATCHES = 10_000


class _UuidInArray(Func):
    output_field = BooleanField()

    def __init__(self, column: str, uuid_array_literal: str):
        super().__init__(F(column))
        self.uuid_array_literal = uuid_array_literal

    def as_sql(self, compiler, connection, **extra_context):
        column_sql, column_params = compiler.compile(self.source_expressions[0])
        return f"{column_sql} = ANY(%s::uuid[])", [
            *column_params,
            self.uuid_array_literal,
        ]


class SearchableGraph(NamedTuple):
    id: str
    slug: str
    name: str
    icon: str


def _resolve_graphs(**filter_kwargs) -> List[SearchableGraph]:
    """
    The matching resource graphs, in a stable order.

    Ordered by slug so anything built from this -- the resource type facet, most
    visibly -- does not reshuffle between requests.
    """
    return [
        SearchableGraph(
            id=str(graph["graphid"]),
            slug=graph["slug"],
            name=graph["name"],
            icon=graph["iconclass"],
        )
        for graph in GraphModel.objects.filter(**filter_kwargs)
        .exclude(slug="arches_system_settings")
        .order_by("slug")
        .values("graphid", "slug", "name", "iconclass")
    ]


def active_resource_graph_slugs() -> List[str]:
    """Every active resource model, in slug order."""
    return [graph.slug for graph in _resolve_graphs(isresource=True, is_active=True)]


def _union_all(querysets: Iterable[QuerySet]) -> QuerySet:
    querysets = list(querysets)
    if not querysets:
        return ResourceInstance.objects.none().values_list(
            "resourceinstanceid", flat=True
        )
    if len(querysets) == 1:
        return querysets[0]
    # resourceinstanceid is a globally-unique UUID PK, disjoint across graphs.
    return querysets[0].union(*querysets[1:], all=True)


def _counts_by_graph_id(matches: QuerySet) -> Dict[str, int]:
    # A pre_filter's ordering would otherwise join graph_id in the GROUP BY and
    # split each graph's count across rows.
    return {
        str(row["graph_id"]): row["count"]
        for row in matches.order_by()
        .values("graph_id")
        .annotate(count=Count("resourceinstanceid"))
    }


def _resource_type_counts(
    graphs: List[SearchableGraph], counts_by_graph_id: Dict[str, int]
) -> List[Dict[str, Any]]:
    # Ordered, so a facet panel built from this does not reshuffle.
    return [
        {
            "graph_id": graph.id,
            "name": graph.name,
            "icon": graph.icon,
            "count": counts_by_graph_id.get(graph.id, 0),
        }
        for graph in graphs
    ]


class SearchCompiler:
    """
    Compiles a whole search payload into the resources it matches.

    Args:
        search_payload (SearchPayload): The resource models to search, the term
            search, and the advanced search payload for each graph.
        user (User): The user the search runs as. Their resource permissions are
            applied to the results.
        pre_filter (QuerySet, optional): A ResourceInstance queryset to search
            within. Each graph compiles inside it rather than over the whole
            graph, and the results come back as that queryset, filtered. It can
            only narrow: the permission filter still applies.
        readable_nodes (ReadableNodes, optional): The nodes the user can read.
            Created from user if not given. Pass the one used for projection and
            aggregation so they agree.
    """

    def __init__(
        self,
        search_payload: SearchPayload,
        user,
        pre_filter: Optional[QuerySet] = None,
        readable_nodes: Optional[ReadableNodes] = None,
    ) -> None:
        self.search_payload = search_payload
        self.user = user
        self.pre_filter = pre_filter
        self.readable_nodes = (
            readable_nodes if readable_nodes is not None else ReadableNodes(user)
        )
        self.facet_registry = FacetRegistry()
        self.search_model_registry = SearchModelRegistry()
        # One payload per graph at most; two for the same graph is already a
        # validation error, so nothing here has to resolve a conflict.
        self.payloads_by_slug = {
            graph_payload.get("graph_slug"): graph_payload
            for graph_payload in search_payload.advanced_search_queries or []
        }

    def compile(self, return_counts: bool = True) -> SearchResult:
        """
        The matches in the graphs graph_slugs names, how many there are, and how
        many of them each of those graphs holds.

        With return_counts=False the counts are left as None and their grouped
        COUNT is never run.
        """
        requested_graphs = self._requested_graphs()
        if not requested_graphs:
            matches = self._base_resources().none()
        else:
            matches = self._permitted_matches(requested_graphs)

        if not return_counts:
            return SearchResult(results=matches)

        # One grouped count gives both the per-graph counts and the total, so a
        # paginator can skip its own COUNT(*).
        counts_by_graph_id = _counts_by_graph_id(matches)
        return SearchResult(
            results=matches,
            scoped_count=sum(counts_by_graph_id.values()),
            resource_type_counts=_resource_type_counts(
                requested_graphs, counts_by_graph_id
            ),
        )

    def _requested_graphs(self) -> List[SearchableGraph]:
        requested_slugs = set(self.search_payload.graph_slugs or [])
        return [graph for graph in self._named_graphs if graph.slug in requested_slugs]

    @cached_property
    def _named_graphs(self) -> List[SearchableGraph]:
        """
        The resource models graph_slugs or an advanced search payload names.

        A named graph may be inactive and must still be searchable. A payload
        naming anything else is refused, because a typo in its graph_slug would
        otherwise drop the payload and return the graph it meant to filter whole.
        """
        queried_slugs = set(self.payloads_by_slug)
        named_slugs = queried_slugs | set(self.search_payload.graph_slugs or [])
        # isresource: a branch graph holds no resources, so searching one could
        # only return nothing.
        named_graphs = (
            _resolve_graphs(slug__in=named_slugs, isresource=True)
            if named_slugs
            else []
        )

        unmatched_slugs = sorted(queried_slugs - {graph.slug for graph in named_graphs})
        if unmatched_slugs:
            raise ValidationError(
                _(
                    "advanced_search_queries names %(slugs)s, which is not a "
                    "resource model being searched."
                ),
                params={"slugs": ", ".join(unmatched_slugs)},
            )

        return named_graphs

    def _base_resources(self) -> QuerySet:
        """
        pre_filter when there is one, so a caller gets back the queryset it
        passed in, filtered, rather than a plain ResourceInstance queryset.
        """
        if self.pre_filter is not None:
            return self.pre_filter
        return ResourceInstance.objects.all()

    def _permitted_matches(self, graphs: List[SearchableGraph]) -> QuerySet:
        """
        Every graph's matches as one query, narrowed by the term search and to
        what the user may see.

        A payload's matches are written into the query as ids when there are
        few of them. More than that are unioned with the rest instead.
        """
        inline_matches = Q()
        unfiltered_graph_ids = [
            graph.id for graph in graphs if graph.slug not in self.payloads_by_slug
        ]
        if unfiltered_graph_ids:
            inline_matches |= Q(graph_id__in=unfiltered_graph_ids)

        broad_graph_matches = []
        for graph in graphs:
            if graph.slug not in self.payloads_by_slug:
                continue
            graph_matches = self._compile_graph(graph).order_by()
            matched_ids = list(
                graph_matches.values_list("resourceinstanceid", flat=True)[
                    : MAX_INLINED_MATCHES + 1
                ]
            )
            if len(matched_ids) > MAX_INLINED_MATCHES:
                broad_graph_matches.append(graph_matches)
            elif matched_ids:
                inline_matches |= Q(
                    _UuidInArray(
                        "resourceinstanceid",
                        "{"
                        + ",".join(str(matched_id) for matched_id in matched_ids)
                        + "}",
                    )
                )

        matches = self._base_resources()
        if broad_graph_matches:
            match_sets = [
                graph_matches.values("resourceinstanceid")
                for graph_matches in broad_graph_matches
            ]
            if inline_matches:
                match_sets.insert(
                    0,
                    ResourceInstance.objects.filter(inline_matches).values(
                        "resourceinstanceid"
                    ),
                )
            matches = matches.filter(
                resourceinstanceid__in=(
                    match_sets[0].union(*match_sets[1:])
                    if len(match_sets) > 1
                    else match_sets[0]
                )
            )
        elif inline_matches:
            matches = matches.filter(inline_matches)
        else:
            matches = matches.none()

        matches = self._filter_by_term_search(matches, graphs)

        return permission_backend.filter_resource_queryset(self.user, matches)

    def _compile_graph(self, graph: SearchableGraph) -> QuerySet:
        """
        What the advanced search payload addressing graph matches, within
        pre_filter when there is one.
        """
        return AdvancedSearchQueryCompiler(
            self.payloads_by_slug[graph.slug],
            facet_registry=self.facet_registry,
            search_model_registry=self.search_model_registry,
            user=self.user,
            readable_nodes=self.readable_nodes,
        ).compile(pre_filter=self._graph_resources(graph.id))

    def _graph_resources(self, graph_id: str) -> QuerySet:
        """
        This graph's resources, narrowed by pre_filter when there is one -- the
        set its advanced search payload compiles over.

        pre_filter is applied here, per graph, as well as to the whole, so a
        narrow pre_filter keeps each graph's compile narrow too.
        """
        resources = ResourceInstance.objects.filter(graph_id=graph_id)

        if self.pre_filter is not None:
            resources = resources.filter(
                resourceinstanceid__in=self.pre_filter.values("resourceinstanceid")
            )

        return resources

    def _filter_by_term_search(
        self, matches: QuerySet, graphs: List[SearchableGraph]
    ) -> QuerySet:
        """
        matches narrowed to what the term search matches, when there is one.
        """
        term_search = self.search_payload.term_search
        if not term_search or not term_search.get("terms"):
            return matches

        max_hops = min(term_search.get("max_hops") or 0, get_max_allowed_hops())
        if max_hops == 0:
            return filter_resources_by_terms(
                matches, term_search["terms"], self.readable_nodes
            )

        return matches.filter(
            resourceinstanceid__in=_union_all(
                get_related_resources_by_terms(
                    term_search["terms"],
                    graph.id,
                    self.readable_nodes,
                    max_hops=max_hops,
                ).values_list("resourceinstanceid", flat=True)
                for graph in graphs
            )
        )
