import Cookies from "js-cookie";

import { generateArchesURL } from "@/arches_vue_components/application";
import { ALT_LABEL, PREF_LABEL } from "@/arches_controlled_lists/constants.ts";
import { buildSearchApiRequestBody } from "@/arches_search/SimpleSearch/utils/search-payload-builder.ts";

import type { FeatureCollection } from "geojson";

import type { ControlledListItem } from "@/arches_controlled_lists/types.ts";
import type { ReferenceSelectNodeValue } from "@/arches_controlled_lists/datatypes/reference-select/types.ts";
import type {
    GroupPayload,
    SearchResults,
} from "@/arches_search/AdvancedSearch/types.ts";
import type {
    DateRangeFilter,
    ExportFormat,
    ExportRequest,
    NodeFilterConfigResponse,
    ResourceFieldFilter,
    ResourceFieldMetadata,
    ResourceSetLimits,
    SavedSearch,
    SaveResourceSetResponse,
    SearchDefinition,
    SearchRequestTerm,
    SearchResultsToSave,
    SharingGroup,
    SortSpec,
    TermSuggestion,
} from "@/arches_search/SimpleSearch/types.ts";

// Throws the error the API sent back, or the status text when it sent none.
async function throwResponseError(response: Response): Promise<never> {
    const errorBody = await response.json().catch(() => null);
    throw new Error(errorBody?.error ?? response.statusText);
}

export async function createSearchMVTContext(params: {
    terms?: SearchRequestTerm[];
    queries?: GroupPayload[];
    graphSlugs?: string[];
    mapFilter?: FeatureCollection | null;
    dateRange?: DateRangeFilter | null;
    resourceFieldFilters?: ResourceFieldFilter[] | null;
    maxHops?: number;
    resourceSetId?: string | null;
}): Promise<{ context_id: string }> {
    const requestPayload = buildSearchApiRequestBody({
        terms: params.terms ?? [],
        queries: params.queries,
        graphSlugs: params.graphSlugs ?? [],
        mapFilter: params.mapFilter ?? null,
        dateRange: params.dateRange ?? null,
        resourceFieldFilters: params.resourceFieldFilters ?? null,
        maxHops: params.maxHops,
        resourceSetId: params.resourceSetId,
    });

    const url = generateArchesURL("arches_search:search_mvt_context");
    const response = await fetch(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-CSRFToken": Cookies.get("csrftoken") || "",
        },
        body: JSON.stringify(requestPayload),
    });
    if (!response.ok) {
        throw new Error(response.statusText);
    }
    return await response.json();
}

export async function fetchSearchResults({
    terms = [],
    queries = [],
    graphSlugs = [],
    mapFilter = null,
    dateRange = null,
    resourceFieldFilters = null,
    maxHops,
    resourceSetId = null,
    page = 1,
    sort,
}: {
    terms?: SearchRequestTerm[];
    queries?: GroupPayload[];
    graphSlugs?: string[];
    mapFilter?: FeatureCollection | null;
    dateRange?: DateRangeFilter | null;
    resourceFieldFilters?: ResourceFieldFilter[] | null;
    maxHops?: number;
    resourceSetId?: string | null;
    page?: number;
    sort?: SortSpec[];
} = {}): Promise<SearchResults> {
    const requestPayload = buildSearchApiRequestBody({
        terms,
        queries,
        graphSlugs,
        mapFilter,
        dateRange,
        resourceFieldFilters,
        maxHops,
        resourceSetId,
        page,
        sort,
    });

    const response = await fetch(generateArchesURL("arches_search:search"), {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-CSRFToken": Cookies.get("csrftoken") || "",
        },
        body: JSON.stringify(requestPayload),
    });

    if (!response.ok) {
        throw new Error(response.statusText);
    }

    return await response.json();
}

export async function fetchNodeFilterConfig(
    graphId: string,
    slug = "filtering",
): Promise<NodeFilterConfigResponse> {
    const response = await fetch(
        generateArchesURL(
            "arches_search:node_filter_config_for_graph",
            { graph_id: graphId },
            { slug },
        ),
    );
    if (!response.ok) {
        throw new Error(response.statusText);
    }
    return response.json();
}

export async function fetchControlledListReferenceValues(
    listId: string,
): Promise<ReferenceSelectNodeValue[]> {
    const response = await fetch(
        generateArchesURL(
            "arches:controlled_list",
            { list_id: listId },
            { flat: "true" },
        ),
    );
    if (!response.ok) {
        throw new Error(response.statusText);
    }
    const data = await response.json();
    return (data.items as ControlledListItem[])
        .filter((item) => !item.guide)
        .map((item) => ({
            list_id: item.list_id,
            uri: item.uri,
            labels: item.values.filter((value) =>
                [PREF_LABEL, ALT_LABEL].includes(value.valuetype_id),
            ),
        }));
}

export async function fetchSearchTermSuggestions(
    query: string,
): Promise<TermSuggestion[]> {
    const response = await fetch(
        generateArchesURL(
            "arches_search:term_suggestion_search",
            {},
            { q: query, lang: "*", flat: "true" },
        ),
    );
    const results = await response.json();
    const suggestions = results.results as Array<TermSuggestion>;

    // Prepend a literal term entry for the raw query string
    suggestions.unshift({ id: Date.now(), datatype: "term", text: query });

    return suggestions;
}

export async function getSavedSearches(
    scope: "mine" | "shared" = "mine",
    search = "",
): Promise<SavedSearch[]> {
    const queryParameters: Record<string, string> = { scope };
    if (search) {
        queryParameters.search = search;
    }
    const response = await fetch(
        generateArchesURL("arches_search:saved_searches", {}, queryParameters),
    );
    if (!response.ok) {
        throw new Error(response.statusText);
    }
    return response.json();
}

export async function createSavedSearch(
    name: string,
    description: string,
    queryDefinition: SearchDefinition,
    groupIds: number[] = [],
): Promise<SavedSearch> {
    const response = await fetch(
        generateArchesURL("arches_search:saved_searches"),
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-CSRFToken": Cookies.get("csrftoken") || "",
            },
            body: JSON.stringify({
                name,
                description,
                query_definition: queryDefinition,
                groups: groupIds,
            }),
        },
    );
    if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        throw new Error(errorBody?.error ?? response.statusText);
    }
    return response.json();
}

export async function updateSavedSearchGroups(
    savedsearchid: string,
    groupIds: number[],
): Promise<SavedSearch> {
    const response = await fetch(
        generateArchesURL("arches_search:saved_search", { savedsearchid }),
        {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                "X-CSRFToken": Cookies.get("csrftoken") || "",
            },
            body: JSON.stringify({ groups: groupIds }),
        },
    );
    if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        throw new Error(errorBody?.error ?? response.statusText);
    }
    return response.json();
}

export async function getSharingGroups(): Promise<SharingGroup[]> {
    const response = await fetch(
        generateArchesURL("arches_search:saved_search_groups"),
    );
    if (!response.ok) {
        throw new Error(response.statusText);
    }
    return response.json();
}

export async function deleteSavedSearch(savedsearchid: string): Promise<void> {
    const response = await fetch(
        generateArchesURL("arches_search:saved_search", { savedsearchid }),
        {
            method: "DELETE",
            headers: {
                "X-CSRFToken": Cookies.get("csrftoken") || "",
            },
        },
    );
    if (!response.ok) {
        throw new Error(response.statusText);
    }
}

export async function exportSearchResults({
    terms = [],
    query,
    graphSlugs = [],
    dateRange = null,
    resourceFieldFilters = null,
    maxHops,
    filename = "search_export",
    allDescriptors = false,
}: {
    terms?: SearchRequestTerm[];
    query?: GroupPayload;
    graphSlugs?: string[];
    dateRange?: DateRangeFilter | null;
    resourceFieldFilters?: ResourceFieldFilter[] | null;
    maxHops?: number;
    filename?: string;
    allDescriptors?: boolean;
}): Promise<void> {
    const requestPayload = buildSearchApiRequestBody({
        terms,
        query,
        graphSlugs,
        mapFilter: null,
        dateRange,
        resourceFieldFilters,
        maxHops,
    });
    requestPayload.filename = filename;
    requestPayload.allDescriptors = allDescriptors;

    const response = await fetch(
        generateArchesURL("arches_search:search_export"),
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-CSRFToken": Cookies.get("csrftoken") || "",
            },
            body: JSON.stringify(requestPayload),
        },
    );

    if (!response.ok) {
        throw new Error(response.statusText);
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    window.URL.revokeObjectURL(url);
}

export async function fetchExportFormats(): Promise<ExportFormat[]> {
    const response = await fetch(
        generateArchesURL("arches_search:search_results_export"),
    );
    if (!response.ok) {
        throw new Error(response.statusText);
    }
    return response.json();
}

export async function startSearchResultsExport({
    terms = [],
    queries,
    graphSlugs = [],
    mapFilter = null,
    dateRange = null,
    resourceFieldFilters = null,
    resourceSetId = null,
    exportRequest,
}: {
    terms?: SearchRequestTerm[];
    queries?: GroupPayload[];
    graphSlugs?: string[];
    mapFilter?: FeatureCollection | null;
    dateRange?: DateRangeFilter | null;
    resourceFieldFilters?: ResourceFieldFilter[] | null;
    resourceSetId?: string | null;
    exportRequest: ExportRequest;
}): Promise<void> {
    const requestPayload = buildSearchApiRequestBody({
        terms,
        queries,
        graphSlugs,
        mapFilter,
        dateRange,
        resourceFieldFilters,
        resourceSetId,
    });
    requestPayload.format = exportRequest.format;
    requestPayload.filename = exportRequest.filename;
    requestPayload.exportConceptsAs = exportRequest.exportConceptsAs;

    const response = await fetch(
        generateArchesURL("arches_search:search_results_export"),
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-CSRFToken": Cookies.get("csrftoken") || "",
            },
            body: JSON.stringify(requestPayload),
        },
    );

    if (!response.ok) {
        await throwResponseError(response);
    }
}

export async function getResourceSetLimits(): Promise<ResourceSetLimits> {
    const response = await fetch(
        generateArchesURL("arches_search:search_results_resource_sets"),
    );
    if (!response.ok) {
        throw new Error(response.statusText);
    }
    return response.json();
}

export async function saveResultsAsResourceSet({
    name,
    description,
    ...search
}: SearchResultsToSave & {
    name: string;
    description: string;
}): Promise<SaveResourceSetResponse> {
    const requestPayload = {
        ...buildSearchApiRequestBody({
            terms: [],
            graphSlugs: [],
            mapFilter: null,
            ...search,
        }),
        name,
        description,
    };

    const response = await fetch(
        generateArchesURL("arches_search:search_results_resource_sets"),
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-CSRFToken": Cookies.get("csrftoken") || "",
            },
            body: JSON.stringify(requestPayload),
        },
    );
    if (!response.ok) {
        await throwResponseError(response);
    }
    return response.json();
}

export async function fetchResourceFieldMetadata(
    graphSlugs: string[] = [],
): Promise<ResourceFieldMetadata[]> {
    const searchParams = new URLSearchParams();
    graphSlugs.forEach((graphSlug) =>
        searchParams.append("graph_slugs", graphSlug),
    );

    const url = `${generateArchesURL(
        "arches_search:resource_field_metadata",
    )}?${searchParams}`;
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(response.statusText);
    }

    const responseJson = await response.json();
    return responseJson.fields;
}
