"""
Runs a whole search: filter, project, order, paginate, aggregate.

The HTTP API is a thin wrapper over this. Anything in the same process -- another
Arches application, a management command, a report -- calls execute_search
directly rather than posting to the endpoint.
"""

from typing import Any, Dict, List, Optional, Tuple

from django.core.paginator import EmptyPage, Paginator
from django.db.models import QuerySet

from arches.app.models.models import ResourceInstance
from arches.app.utils.betterJSONSerializer import JSONSerializer

from arches_search.utils.readable_nodes import ReadableNodes
from arches_search.utils.search.additional_data import node_values
from arches_search.utils.search.additional_data.additional_data import (
    AdditionalData,
    validate_additional_data,
)
from arches_search.utils.search.compiler import SearchCompiler
from arches_search.utils.search.types import SearchRequest, SearchResponse
from arches_search.utils.search.validation import (
    validate_paging,
    validate_search_payload,
)
from arches_search.utils.search.aggregation import build_aggregations
from arches_search.utils.search.sorting import SORT_TYPE_NODE, SortResolver


def execute_search(
    search_request: SearchRequest, user, pre_filter: Optional[QuerySet] = None
) -> SearchResponse:
    """
    Raises ValidationError for anything the caller got wrong, which the API
    turns into a 400.

    pre_filter is an existing ResourceInstance queryset to search within; see
    SearchCompiler.
    """
    payload = search_request.payload

    validate_search_payload(payload)
    validate_additional_data(search_request.additional_data)
    validate_paging(search_request.page, search_request.page_size)
    sort_resolver = SortResolver(search_request.sort)

    # Shared, so filtering, projection and aggregation agree on what the user
    # can read.
    readable_nodes = ReadableNodes(user)

    # Compiling validates the payload as it goes, so it belongs inside the same
    # guarded stretch: an unknown field is a bad request, not a 500.
    search_result = SearchCompiler(
        payload, user, pre_filter=pre_filter, readable_nodes=readable_nodes
    ).compile()

    additional_data = AdditionalData(search_request.additional_data, readable_nodes)

    sort_nodes = node_values.resolve(
        _node_keys_an_ordering_needs(sort_resolver), readable_nodes
    )

    ordered_ids = sort_resolver.apply(
        search_result.results, sort_nodes=sort_nodes
    ).values_list("resourceinstanceid", flat=True)

    paginator = Paginator(ordered_ids, search_request.page_size)
    # Skips Paginator's own COUNT(*) -- the total is already known.
    paginator.count = search_result.scoped_count

    try:
        results_page = paginator.page(search_request.page)
        page_ids = list(results_page.object_list)
        has_next, has_previous = results_page.has_next(), results_page.has_previous()
    except EmptyPage:
        page_ids = []
        has_next, has_previous = False, True

    searched_resources = (
        pre_filter if pre_filter is not None else ResourceInstance.objects.all()
    )
    page_resources_by_id = {
        resource.pk: resource
        for resource in additional_data.annotate(
            searched_resources.filter(resourceinstanceid__in=page_ids)
        )
    }
    page_resources = [
        page_resources_by_id[resource_id]
        for resource_id in page_ids
        if resource_id in page_resources_by_id
    ]

    return SearchResponse(
        resources=_serialize_resources(page_resources, additional_data),
        pagination={
            "page": search_request.page,
            "page_size": search_request.page_size,
            "total_results": paginator.count,
            "num_pages": paginator.num_pages,
            "has_next": has_next,
            "has_previous": has_previous,
        },
        aggregations=(
            build_aggregations(
                search_result.results, search_request.aggregations, readable_nodes
            )
            if search_request.aggregations
            else {}
        ),
        resource_type_counts=search_result.resource_type_counts,
    )


def _node_keys_an_ordering_needs(
    sort_resolver: SortResolver,
) -> List[Tuple[str, str]]:
    """The (graph_slug, node_alias) pairs the sort specs order by."""
    return [
        (sort_spec["graph_slug"], sort_spec["node_alias"])
        for sort_spec in sort_resolver.sort_specs
        if sort_spec["type"] == SORT_TYPE_NODE
    ]


def _serialize_resources(
    page_resources, additional_data: AdditionalData
) -> List[Dict[str, Any]]:
    additional_data_by_resource = additional_data.format(page_resources)

    serialized_resources = []
    for resource in page_resources:
        serialized = JSONSerializer().serializeToPython(resource)
        serialized["additional_data"] = additional_data_by_resource.get(
            str(resource.pk), {}
        )
        serialized_resources.append(serialized)
    return serialized_resources
