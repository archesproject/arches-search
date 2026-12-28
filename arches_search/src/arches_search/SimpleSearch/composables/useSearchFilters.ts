import { computed, inject, nextTick, provide, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import { getGraphs } from "@/arches_search/AdvancedSearch/api.ts";
import {
    createSearchMVTContext,
    fetchNodeFilterConfig,
    fetchSearchResults,
    searchMVTTileUrl,
} from "@/arches_search/SimpleSearch/api.ts";
import {
    buildAttributeFilterQuery,
    formatAttributeFilterValue,
    parseAttributeFilterValue,
} from "@/arches_search/SimpleSearch/components/attribute-filters/registry.ts";
import {
    buildRequestDateRange,
    buildRequestQueries,
    buildRequestTerms,
    foldQueriesIntoAdvancedQuery,
} from "@/arches_search/SimpleSearch/utils/search-definition.ts";
import { useLocationSummary } from "@/arches_search/SimpleSearch/composables/useLocationSummary.ts";
import { collectAdvancedQueryAreas } from "@/arches_search/SimpleSearch/utils/advanced-query-areas.ts";
import { toPlainText } from "@/arches_search/SimpleSearch/utils/plain-text.ts";
import { TERM_SEARCH_MAX_HOPS } from "@/arches_search/SimpleSearch/utils/search-payload-builder.ts";

import {
    ACTIVE_FILTER_KIND_TERM,
    ADVANCED_QUERY_KEY,
    TERM_KIND_CONTROLLED_TERM,
    TERM_KIND_RECORD,
    TIME_FILTER_QUERY_KEY,
} from "@/arches_search/SimpleSearch/types.ts";

import type { ComputedRef, InjectionKey, Ref } from "vue";
import type {
    GraphModel,
    GroupPayload,
    QueryBuilderGroup,
    ResourceTypeCount,
    SearchResults,
} from "@/arches_search/AdvancedSearch/types.ts";
import type {
    ActiveFilter,
    DateRangeFilter,
    LocationSummary,
    LocationSummaryStatus,
    NodeFilterConfigNode,
    ResourceFieldFilter,
    ResourceType,
    SearchDefinition,
    SearchMVTContext,
    SearchRequestTerm,
    SerializedTerm,
    SortSpec,
    TermKind,
} from "@/arches_search/SimpleSearch/types.ts";
import type { FeatureCollection } from "geojson";

interface ExportPayload {
    terms: SearchRequestTerm[];
    queries: GroupPayload[];
    graphSlugs: string[];
    mapFilter: FeatureCollection | null;
    dateRange: DateRangeFilter | null;
    resourceFieldFilters: ResourceFieldFilter[] | null;
    maxHops: number;
}

// What switching away from a single resource model removed, kept so the
// change can be undone.
export interface DroppedFilters {
    previousGraphs: ResourceType[];
    nextGraphCount: number;
    queries: [string, GroupPayload][];
    attributeValues: Record<string, unknown>;
    hasTimeFilter: boolean;
    attributeFilterCount: number;
}

interface SearchFilters {
    activeFilters: ComputedRef<ActiveFilter[]>;
    activeGraphs: Ref<ResourceType[]>;
    advancedQuery: Ref<GroupPayload | null>;
    // The areas of the advanced query's location conditions, while it applies
    advancedQueryAreas: ComputedRef<FeatureCollection | null>;
    advancedQueryDraft: Ref<QueryBuilderGroup | null>;
    attributeFilterValues: ComputedRef<Record<string, unknown>>;
    unrepresentedQueryKeys: ComputedRef<string[]>;
    availableGraphs: Ref<ResourceType[]>;
    loadAvailableGraphs(): Promise<void>;
    currentPage: Ref<number>;
    droppedFilters: Ref<DroppedFilters | null>;
    includeRelated: Ref<boolean>;
    isSearching: Ref<boolean>;
    // A search for a fresh first page of results is waiting or running. Unlike
    // isSearching it is set as soon as the search is asked for, before its
    // debounce, and never by loading the next page of the same results.
    isLoadingNewResults: Ref<boolean>;
    mapFilter: Ref<FeatureCollection | null>;
    nodeFilterConfigNodes: ComputedRef<NodeFilterConfigNode[]>;
    resourceFieldFilters: Ref<Map<string, ResourceFieldFilter>>;
    queries: ComputedRef<ReadonlyMap<string, GroupPayload>>;
    resultsTileUrl: ComputedRef<string | null>;
    // How many matches have a location, and the box around them. Asked for
    // only by loadResultsLocationSummary, so searches never wait for it.
    resultsLocationSummary: Ref<LocationSummary | null>;
    resultsLocationSummaryStatus: Ref<LocationSummaryStatus>;
    loadResultsLocationSummary(): Promise<void>;
    resultsGraphs: Ref<ResourceType[]>;
    // How many matches each resource model holds under every filter except the
    // resource model selection, so unselected models keep their counts.
    resourceTypeCounts: Ref<ResourceTypeCount[]>;
    savedSearchName: Ref<string | null>;
    // The open saved search's description; null when it has none, or when no
    // saved search is open
    savedSearchDescription: Ref<string | null>;
    // The opened saved search as it was applied, to tell what has changed
    // since. Null when no saved search is open.
    savedSearchDefinition: Ref<SearchDefinition | null>;
    // The current search was just saved under this name: it is now that
    // saved search, unchanged
    markSearchSaved(
        name: string,
        definition: SearchDefinition,
        description: string | null,
    ): void;
    searchResults: Ref<SearchResults>;
    singleActiveGraph: ComputedRef<ResourceType | null>;
    sort: Ref<SortSpec[]>;
    applySearchDefinition(
        definition: SearchDefinition,
        searchName: string | null,
        searchDescription?: string | null,
    ): Promise<void>;
    applyAdvancedQuery(payload: GroupPayload | null): void;
    foldUnrepresentedQueriesIntoAdvancedQuery(): void;
    clearAll(): void;
    clearAttributeFilter(nodeAlias: string): void;
    clearMapFilter(): void;
    clearQuery(filterKey: string): void;
    clearTermFilter(id: string): void;
    getExportPayload(): ExportPayload;
    getSearchDefinition(): SearchDefinition;
    search(page?: number): void;
    setAdvancedQuery(payload: GroupPayload | null): void;
    setAdvancedQueryDraft(root: QueryBuilderGroup | null): void;
    setAttributeFilter(nodeAlias: string, value: unknown): void;
    setGraphsBySlug(graphSlugs: string[]): Promise<void>;
    setIncludeRelated(include: boolean): void;
    setMapFilter(featureCollection: FeatureCollection): void;
    setQuery(filterKey: string, payload: GroupPayload): void;
    setResourceFieldFilter(
        field: string,
        filter: ResourceFieldFilter | null,
    ): void;
    clearResourceFieldFilters(): void;
    restoreDroppedFilters(): Promise<void>;
    setSort(next: SortSpec[]): void;
    setTermFilter(term: SerializedTerm): void;
    toggleGraph(resourceType: ResourceType): void;
}

const FIRST_SEARCH_PAGE = 1;
const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_RESULTS_PAGE_SIZE = 25;
const SEARCH_FILTERS_KEY: InjectionKey<SearchFilters> = Symbol("searchFilters");
// Empty by default: the user must pick a sort before one is applied. Populate
// with SortSpec entries to preset a sort without requiring user selection.
const DEFAULT_SORT: SortSpec[] = [];

function createSearchFilters(): SearchFilters {
    const { $gettext } = useGettext();
    const terms = ref<SerializedTerm[]>([]);
    const queries = ref<Map<string, GroupPayload>>(new Map());
    const advancedQuery = ref<GroupPayload | null>(null);
    const advancedQueryDraft = ref<QueryBuilderGroup | null>(null);
    const mapFilter = ref<FeatureCollection | null>(null);
    // Whether term matches also bring in resources related to the matches.
    const includeRelated = ref(false);
    // Not including related resources is a search of no hops.
    const requestMaxHops = computed(() =>
        includeRelated.value ? TERM_SEARCH_MAX_HOPS : 0,
    );
    // Keyed by field name so re-selecting a field replaces its filter rather
    // than stacking a second, contradictory one.
    const resourceFieldFilters = ref<Map<string, ResourceFieldFilter>>(
        new Map(),
    );
    const activeGraphs = ref<ResourceType[]>([]);
    // Every searchable resource model.
    const availableGraphs = ref<ResourceType[]>([]);
    let availableGraphsRequest: Promise<void> | null = null;
    const nodeFilterConfigNodesByGraphId = ref<
        Record<string, NodeFilterConfigNode[]>
    >({});
    const storedAttributeFilterValues = ref<Record<string, unknown>>({});
    const droppedFilters = ref<DroppedFilters | null>(null);
    const savedSearchName = ref<string | null>(null);
    const savedSearchDescription = ref<string | null>(null);
    const savedSearchDefinition = ref<SearchDefinition | null>(null);
    const resultsGraphs = ref<ResourceType[]>([]);
    const searchResults = ref<SearchResults>(createEmptySearchResults());
    const resourceTypeCounts = ref<ResourceTypeCount[]>([]);
    let resourceTypeCountsParamsKey: string | null = null;
    const isSearching = ref(false);
    const isLoadingNewResults = ref(false);
    const currentPage = ref(FIRST_SEARCH_PAGE);
    const mvtContextId = ref<string | null>(null);
    const {
        summary: resultsLocationSummary,
        status: resultsLocationSummaryStatus,
        load: loadResultsLocationSummary,
    } = useLocationSummary(mvtContextId);
    const sort = ref<SortSpec[]>(DEFAULT_SORT);
    let searchTimeout: ReturnType<typeof setTimeout> | null = null;
    let mvtContextParamsKey: string | null = null;

    // Only while the query's model is searched, as the query applies then
    const advancedQueryAreas = computed<FeatureCollection | null>(() => {
        const query = advancedQuery.value;
        if (
            !query ||
            !getRequestGraphs().some((graph) => graph.slug === query.graph_slug)
        ) {
            return null;
        }
        return collectAdvancedQueryAreas(query);
    });

    const resultsTileUrl = computed<string | null>(() => {
        if (!mvtContextId.value) {
            return null;
        }
        return searchMVTTileUrl(mvtContextId.value);
    });

    const activeFilters = computed<ActiveFilter[]>(() => {
        return terms.value.map((term) => ({
            id: term.id,
            text: toPlainText(term.text),
            clear: () => clearTermFilter(term.id),
            inverted: term.inverted,
            toggleInverted: () =>
                setTermFilter({ ...term, inverted: !term.inverted }),
            kind: term.termKind ?? ACTIVE_FILTER_KIND_TERM,
            category: getTermFilterCategory(term.termKind),
            icon: term.icon || getTermFilterIcon(term.termKind),
            options: term.options,
        }));
    });

    const queriesView = computed<ReadonlyMap<string, GroupPayload>>(
        () => queries.value,
    );

    const singleActiveGraph = computed<ResourceType | null>(() => {
        if (activeGraphs.value.length !== 1) {
            return null;
        }
        return activeGraphs.value[0];
    });

    const nodeFilterConfigNodes = computed<NodeFilterConfigNode[]>(() =>
        nodeFilterConfigNodesFor(activeGraphs.value),
    );

    // A value the widget emitted wins over one parsed back out of its query:
    // re-parsing while the user types would rewrite their input.
    const attributeFilterValues = computed<Record<string, unknown>>(() => {
        return Object.fromEntries(
            nodeFilterConfigNodes.value.flatMap((node) => {
                const query = queries.value.get(node.node_alias);
                if (!query) {
                    return [];
                }
                const value =
                    storedAttributeFilterValues.value[node.node_alias] ??
                    parseAttributeFilterValue(node, query);
                return [[node.node_alias, value]];
            }),
        );
    });

    // Keyed queries the filters cannot show, like those of searches saved
    // before a node had a filter.
    const unrepresentedQueryKeys = computed<string[]>(() => {
        const representedKeys = new Set<string>([TIME_FILTER_QUERY_KEY]);
        for (const node of nodeFilterConfigNodes.value) {
            const formattedValue = formatAttributeFilterValue(
                node,
                attributeFilterValues.value[node.node_alias],
                $gettext,
            );
            if (queries.value.has(node.node_alias) && formattedValue) {
                representedKeys.add(node.node_alias);
            }
        }
        return [...queries.value.keys()].filter(
            (filterKey) => !representedKeys.has(filterKey),
        );
    });

    watch(activeGraphs, (graphs, previousGraphs) => {
        dropFiltersForOtherGraphs(graphs, previousGraphs);
        void loadNodeFilterConfig(singleActiveGraph.value);
    });

    function getTermFilterCategory(termKind?: TermKind): string {
        if (termKind === TERM_KIND_CONTROLLED_TERM) {
            return $gettext("Term");
        }
        if (termKind === TERM_KIND_RECORD) {
            return $gettext("Record");
        }
        return $gettext("Search");
    }

    function getTermFilterIcon(termKind?: TermKind): string {
        if (termKind === TERM_KIND_CONTROLLED_TERM) {
            return "pi pi-tag";
        }
        if (termKind === TERM_KIND_RECORD) {
            return "pi pi-database";
        }
        return "pi pi-search";
    }

    // Time and attribute filters only exist while exactly one resource model is
    // selected, and filter that model; switching models leaves them behind.
    function dropFiltersForOtherGraphs(
        graphs: ResourceType[],
        previousGraphs: ResourceType[],
    ): void {
        const nextGraphSlug = graphs.length === 1 ? graphs[0].slug : null;
        const singleGraphFilterKeys = [
            TIME_FILTER_QUERY_KEY,
            ...nodeFilterConfigNodesFor(previousGraphs).map(
                (node) => node.node_alias,
            ),
        ];

        const nextQueries = new Map(queries.value);
        const removedQueries: [string, GroupPayload][] = [];
        for (const filterKey of singleGraphFilterKeys) {
            const query = nextQueries.get(filterKey);
            if (query && query.graph_slug !== nextGraphSlug) {
                nextQueries.delete(filterKey);
                removedQueries.push([filterKey, query]);
            }
        }
        if (removedQueries.length > 0) {
            const removedKeys = new Set(
                removedQueries.map(([filterKey]) => filterKey),
            );
            droppedFilters.value = {
                previousGraphs,
                nextGraphCount: graphs.length,
                queries: removedQueries,
                attributeValues: Object.fromEntries(
                    Object.entries(storedAttributeFilterValues.value).filter(
                        ([nodeAlias]) => removedKeys.has(nodeAlias),
                    ),
                ),
                hasTimeFilter: removedKeys.has(TIME_FILTER_QUERY_KEY),
                attributeFilterCount: removedQueries.filter(
                    ([filterKey]) => filterKey !== TIME_FILTER_QUERY_KEY,
                ).length,
            };
        }
        queries.value = nextQueries;
        storedAttributeFilterValues.value = {};
    }

    // Selects the single resource model again, then puts back what leaving it
    // removed: only once the selection change has dropped its own filters,
    // or that would remove the restored ones.
    async function restoreDroppedFilters(): Promise<void> {
        const dropped = droppedFilters.value;
        if (!dropped) {
            return;
        }
        droppedFilters.value = null;
        activeGraphs.value = dropped.previousGraphs;
        await nextTick();

        const nextQueries = new Map(queries.value);
        for (const [filterKey, query] of dropped.queries) {
            nextQueries.set(filterKey, query);
        }
        queries.value = nextQueries;
        storedAttributeFilterValues.value = {
            ...storedAttributeFilterValues.value,
            ...dropped.attributeValues,
        };
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    function nodeFilterConfigNodesFor(
        graphs: ResourceType[],
    ): NodeFilterConfigNode[] {
        const graphId = graphs.length === 1 ? graphs[0].id : null;
        if (!graphId) {
            return [];
        }
        return nodeFilterConfigNodesByGraphId.value[graphId] ?? [];
    }

    async function loadNodeFilterConfig(
        graph: ResourceType | null,
    ): Promise<void> {
        const graphId = graph?.id;
        if (!graphId) {
            return;
        }

        try {
            const config = await fetchNodeFilterConfig(graphId);
            nodeFilterConfigNodesByGraphId.value = {
                ...nodeFilterConfigNodesByGraphId.value,
                [graphId]: config.nodes,
            };
        } catch (error) {
            console.error(error);
        }
    }

    function setTermFilter(term: SerializedTerm): void {
        const existingIndex = terms.value.findIndex(
            (existingTerm) => existingTerm.id === term.id,
        );
        const nextTerms = [...terms.value];
        if (existingIndex === -1) {
            nextTerms.push(term);
        } else {
            nextTerms[existingIndex] = term;
        }
        terms.value = nextTerms;
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    function clearTermFilter(id: string): void {
        terms.value = terms.value.filter((term) => term.id !== id);
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    function setQuery(filterKey: string, payload: GroupPayload): void {
        const next = new Map(queries.value);
        next.set(filterKey, payload);
        queries.value = next;
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    function clearQuery(filterKey: string): void {
        const next = new Map(queries.value);
        next.delete(filterKey);
        queries.value = next;
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    // Each attribute-filter widget emits a datatype-specific value; the registry
    // turns it into a query (or null to clear). Query-shape logic lives in the
    // per-datatype builders, so this handler stays datatype-agnostic.
    function setAttributeFilter(nodeAlias: string, value: unknown): void {
        storedAttributeFilterValues.value = {
            ...storedAttributeFilterValues.value,
            [nodeAlias]: value,
        };

        const node = nodeFilterConfigNodes.value.find(
            (candidate) => candidate.node_alias === nodeAlias,
        );
        const graphSlug = singleActiveGraph.value?.slug;
        if (!node || !graphSlug) {
            return;
        }

        const query = buildAttributeFilterQuery(node, value, graphSlug);
        if (query) {
            setQuery(nodeAlias, query);
        } else {
            clearQuery(nodeAlias);
        }
    }

    function clearAttributeFilter(nodeAlias: string): void {
        const { [nodeAlias]: _removedValue, ...remainingValues } =
            storedAttributeFilterValues.value;
        storedAttributeFilterValues.value = remainingValues;
        clearQuery(nodeAlias);
    }

    function setAdvancedQuery(payload: GroupPayload | null): void {
        advancedQuery.value = payload;
        advancedQueryDraft.value = null;
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    function foldUnrepresentedQueriesIntoAdvancedQuery(): void {
        const unrepresentedQueries = new Map(
            [...queries.value].filter(([filterKey]) =>
                unrepresentedQueryKeys.value.includes(filterKey),
            ),
        );
        const folded = foldQueriesIntoAdvancedQuery(
            advancedQuery.value,
            unrepresentedQueries,
        );
        if (!folded) {
            return;
        }
        const nextQueries = new Map(queries.value);
        for (const foldedKey of folded.foldedKeys) {
            nextQueries.delete(foldedKey);
        }
        queries.value = nextQueries;
        advancedQuery.value = folded.advancedQuery;
        advancedQueryDraft.value = null;
    }

    // Advanced Search runs its own search over the query alone; Simple Search
    // searches again with it when next opened.
    function applyAdvancedQuery(payload: GroupPayload | null): void {
        advancedQuery.value = payload;
    }

    function setAdvancedQueryDraft(root: QueryBuilderGroup | null): void {
        advancedQueryDraft.value = root;
    }

    function setMapFilter(featureCollection: FeatureCollection): void {
        mapFilter.value = featureCollection;
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    function clearMapFilter(): void {
        mapFilter.value = null;
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    function resetFilters(): void {
        terms.value = [];
        queries.value = new Map();
        advancedQuery.value = null;
        advancedQueryDraft.value = null;
        storedAttributeFilterValues.value = {};
        mapFilter.value = null;
        resourceFieldFilters.value = new Map();
        activeGraphs.value = [];
        savedSearchName.value = null;
        savedSearchDescription.value = null;
        savedSearchDefinition.value = null;
        currentPage.value = FIRST_SEARCH_PAGE;
    }

    function clearAll(): void {
        resetFilters();
        search();
    }

    function loadAvailableGraphs(): Promise<void> {
        if (!availableGraphsRequest) {
            availableGraphsRequest = getGraphs()
                .then((graphs: GraphModel[]) => {
                    availableGraphs.value = graphs
                        .filter((graph) => graph.isresource && graph.is_active)
                        .map((graph) => ({
                            id: graph.graphid,
                            slug: graph.slug,
                            label: graph.name,
                            icon: graph.iconclass,
                        }));
                })
                .catch((error) => {
                    // Unset, so a later search can retry.
                    availableGraphsRequest = null;
                    throw error;
                });
        }
        return availableGraphsRequest;
    }

    function getRequestGraphs(): ResourceType[] {
        // "All" is an empty activeGraphs; the API will not accept that as a
        // selection, so it has to be spelled out.
        if (activeGraphs.value.length > 0) {
            return activeGraphs.value;
        }
        return availableGraphs.value;
    }

    function getRequestQueries(requestGraphSlugs: string[]): GroupPayload[] {
        return buildRequestQueries(
            [...queries.value.values()],
            advancedQuery.value,
            requestGraphSlugs,
        );
    }

    function setGraphs(graphs: ResourceType[]): void {
        activeGraphs.value = graphs;
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    function findAvailableGraphs(graphSlugs: string[]): ResourceType[] {
        return graphSlugs
            .map((slug) =>
                availableGraphs.value.find((graph) => graph.slug === slug),
            )
            .filter((graph): graph is ResourceType => graph !== undefined);
    }

    // "All" is saved as every resource model by name, which reads back as each
    // one selected individually; selecting every one is "All". With only one
    // model, keeping it selected keeps its time and attribute filters.
    function findSavedGraphSelection(graphSlugs: string[]): ResourceType[] {
        const savedGraphs = findAvailableGraphs(graphSlugs);
        if (
            availableGraphs.value.length > 1 &&
            savedGraphs.length === availableGraphs.value.length
        ) {
            return [];
        }
        return savedGraphs;
    }

    async function setGraphsBySlug(graphSlugs: string[]): Promise<void> {
        await loadAvailableGraphs();
        setGraphs(findAvailableGraphs(graphSlugs));
    }

    function toggleGraph(resourceType: ResourceType): void {
        if (resourceType.id === null) {
            setGraphs([]);
            return;
        }

        const isActive = activeGraphs.value.some(
            (graph) => graph.id === resourceType.id,
        );

        let nextGraphs: ResourceType[];
        if (isActive) {
            nextGraphs = activeGraphs.value.filter(
                (graph) => graph.id !== resourceType.id,
            );
        } else {
            nextGraphs = [...activeGraphs.value, resourceType];
        }

        setGraphs(nextGraphs);
    }

    function setIncludeRelated(include: boolean): void {
        includeRelated.value = include;
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    function setSort(next: SortSpec[]): void {
        sort.value = next;
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    function search(page = currentPage.value): void {
        if (searchTimeout) {
            clearTimeout(searchTimeout);
        }
        if (page === FIRST_SEARCH_PAGE) {
            isLoadingNewResults.value = true;
        }

        searchTimeout = setTimeout(async () => {
            currentPage.value = page;
            isSearching.value = true;

            try {
                await loadAvailableGraphs();
                const requestGraphs = getRequestGraphs();
                const requestGraphSlugs = requestGraphs.map(
                    (graph) => graph.slug,
                );
                const searchParams = {
                    terms: buildRequestTerms(terms.value),
                    queries: getRequestQueries(requestGraphSlugs),
                    dateRange: buildRequestDateRange([
                        ...queries.value.values(),
                    ]),
                    page,
                    graphSlugs: requestGraphSlugs,
                    mapFilter: mapFilter.value,
                    resourceFieldFilters: getRequestResourceFieldFilters(),
                    maxHops: requestMaxHops.value,
                    sort: sort.value,
                };

                const { page: _page, sort: _sort, ...mvtParams } = searchParams;
                const mvtParamsKey = JSON.stringify(mvtParams);
                let mapContextRequest: Promise<SearchMVTContext | null> =
                    Promise.resolve(null);
                if (
                    page === FIRST_SEARCH_PAGE &&
                    mvtParamsKey !== mvtContextParamsKey
                ) {
                    mapContextRequest = createSearchMVTContext(mvtParams).catch(
                        (error) => {
                            throw new Error(
                                `Failed to create MVT context: ${error.message}`,
                            );
                        },
                    );
                }
                const allGraphSlugs = availableGraphs.value.map(
                    (graph) => graph.slug,
                );
                const countParams = {
                    ...mvtParams,
                    queries: getRequestQueries(allGraphSlugs),
                    graphSlugs: allGraphSlugs,
                };
                const countParamsKey = JSON.stringify(countParams);
                const isSearchingAllGraphs = activeGraphs.value.length === 0;
                let resourceTypeCountsRequest: Promise<
                    ResourceTypeCount[] | null
                > = Promise.resolve(null);
                if (
                    page === FIRST_SEARCH_PAGE &&
                    !isSearchingAllGraphs &&
                    countParamsKey !== resourceTypeCountsParamsKey
                ) {
                    resourceTypeCountsRequest =
                        fetchAllResourceTypeCounts(countParams);
                }
                const [results, context, allResourceTypeCounts] =
                    await Promise.all([
                        fetchSearchResults(searchParams),
                        mapContextRequest,
                        resourceTypeCountsRequest,
                    ]);

                if (page > FIRST_SEARCH_PAGE) {
                    searchResults.value = {
                        ...results,
                        resources: [
                            ...searchResults.value.resources,
                            ...results.resources,
                        ],
                    };
                } else {
                    searchResults.value = results;
                }

                resultsGraphs.value = requestGraphs;
                if (page === FIRST_SEARCH_PAGE && isSearchingAllGraphs) {
                    resourceTypeCounts.value =
                        results.resource_type_counts ?? [];
                    resourceTypeCountsParamsKey = countParamsKey;
                } else if (allResourceTypeCounts !== null) {
                    resourceTypeCounts.value = allResourceTypeCounts;
                    resourceTypeCountsParamsKey = countParamsKey;
                }
                if (context !== null) {
                    mvtContextId.value = context.context_id;
                    mvtContextParamsKey = mvtParamsKey;
                }
            } catch (error) {
                console.error(error);
            } finally {
                isSearching.value = false;
                isLoadingNewResults.value = false;
            }
        }, SEARCH_DEBOUNCE_MS);
    }

    // A search over every resource model with the same filters, for its counts
    // alone. On failure the previous counts stay, and the next search retries.
    async function fetchAllResourceTypeCounts(
        countParams: Omit<
            NonNullable<Parameters<typeof fetchSearchResults>[0]>,
            "page"
        >,
    ): Promise<ResourceTypeCount[] | null> {
        try {
            const results = await fetchSearchResults({
                ...countParams,
                page: FIRST_SEARCH_PAGE,
            });
            return results.resource_type_counts ?? [];
        } catch (error) {
            console.error(error);
            return null;
        }
    }

    function setResourceFieldFilter(
        field: string,
        filter: ResourceFieldFilter | null,
    ) {
        const next = new Map(resourceFieldFilters.value);
        if (filter === null) {
            next.delete(field);
        } else {
            next.set(field, filter);
        }
        resourceFieldFilters.value = next;
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    function clearResourceFieldFilters(): void {
        resourceFieldFilters.value = new Map();
        currentPage.value = FIRST_SEARCH_PAGE;
        search();
    }

    function getRequestResourceFieldFilters(): ResourceFieldFilter[] | null {
        const filters = [...resourceFieldFilters.value.values()];
        return filters.length > 0 ? filters : null;
    }

    function getSearchDefinition(): SearchDefinition {
        const serializedTerms = terms.value.map(serializeTerm);

        const savedQueries: Record<string, GroupPayload> = Object.fromEntries(
            queries.value,
        );
        if (advancedQuery.value) {
            savedQueries[ADVANCED_QUERY_KEY] = advancedQuery.value;
        }

        return {
            terms: serializedTerms,
            queries: savedQueries,
            graphSlugs: getRequestGraphs().map((graph) => graph.slug),
            mapFilter: mapFilter.value,
            sort: sort.value,
            includeRelated: includeRelated.value,
        };
    }

    async function applySearchDefinition(
        definition: SearchDefinition,
        searchName: string | null,
        searchDescription: string | null = null,
    ): Promise<void> {
        await loadAvailableGraphs();

        resetFilters();
        const { [ADVANCED_QUERY_KEY]: savedAdvancedQuery, ...keyedQueries } =
            definition.queries;

        terms.value = definition.terms;
        queries.value = new Map(Object.entries(keyedQueries));
        advancedQuery.value = savedAdvancedQuery ?? null;
        mapFilter.value = definition.mapFilter;
        activeGraphs.value = findSavedGraphSelection(definition.graphSlugs);
        sort.value = definition.sort;
        includeRelated.value = definition.includeRelated;
        savedSearchName.value = searchName;
        savedSearchDescription.value =
            searchName === null ? null : searchDescription;
        search();
        // Taken once the graph watcher has run, since it can drop filters the
        // saved search's types cannot hold
        await nextTick();
        savedSearchDefinition.value =
            searchName === null
                ? null
                : JSON.parse(JSON.stringify(getSearchDefinition()));
    }

    function markSearchSaved(
        name: string,
        definition: SearchDefinition,
        description: string | null,
    ): void {
        savedSearchName.value = name;
        savedSearchDescription.value = description;
        savedSearchDefinition.value = JSON.parse(JSON.stringify(definition));
    }

    function getExportPayload(): ExportPayload {
        const requestGraphSlugs = getRequestGraphs().map((graph) => graph.slug);
        return {
            terms: buildRequestTerms(terms.value),
            queries: getRequestQueries(requestGraphSlugs),
            graphSlugs: requestGraphSlugs,
            mapFilter: mapFilter.value,
            dateRange: buildRequestDateRange([...queries.value.values()]),
            resourceFieldFilters: getRequestResourceFieldFilters(),
            maxHops: requestMaxHops.value,
        };
    }

    return {
        activeFilters,
        activeGraphs,
        advancedQuery,
        advancedQueryAreas,
        advancedQueryDraft,
        attributeFilterValues,
        unrepresentedQueryKeys,
        availableGraphs,
        loadAvailableGraphs,
        applyAdvancedQuery,
        foldUnrepresentedQueriesIntoAdvancedQuery,
        applySearchDefinition,
        clearAll,
        clearAttributeFilter,
        clearMapFilter,
        clearQuery,
        clearTermFilter,
        currentPage,
        droppedFilters,
        getSearchDefinition,
        getExportPayload,
        includeRelated,
        isSearching,
        isLoadingNewResults,
        mapFilter,
        nodeFilterConfigNodes,
        queries: queriesView,
        resourceFieldFilters,
        resultsTileUrl,
        resultsLocationSummary,
        resultsLocationSummaryStatus,
        loadResultsLocationSummary,
        resultsGraphs,
        resourceTypeCounts,
        savedSearchName,
        savedSearchDescription,
        savedSearchDefinition,
        markSearchSaved,
        search,
        setAdvancedQuery,
        setAdvancedQueryDraft,
        setAttributeFilter,
        setResourceFieldFilter,
        clearResourceFieldFilters,
        restoreDroppedFilters,
        searchResults,
        setGraphsBySlug,
        setIncludeRelated,
        setMapFilter,
        setQuery,
        setSort,
        setTermFilter,
        singleActiveGraph,
        sort,
        toggleGraph,
    };
}

function serializeTerm(term: SerializedTerm): SerializedTerm {
    const serializedTerm: SerializedTerm = {
        id: term.id,
        text: term.text,
        inverted: term.inverted,
    };
    if (term.termKind) {
        serializedTerm.termKind = term.termKind;
    }
    if (term.itemId) {
        serializedTerm.itemId = term.itemId;
    }
    if (term.datatype) {
        serializedTerm.datatype = term.datatype;
    }
    if (term.termKind === TERM_KIND_RECORD && term.icon) {
        serializedTerm.icon = term.icon;
    }
    if (term.options !== undefined) {
        serializedTerm.options = term.options;
    }
    return serializedTerm;
}

function createEmptySearchResults(): SearchResults {
    return {
        resources: [],
        aggregations: {},
        pagination: {
            page: FIRST_SEARCH_PAGE,
            page_size: SEARCH_RESULTS_PAGE_SIZE,
            total_results: 0,
            total_pages: 0,
            has_next: false,
            has_previous: false,
        },
        resource_type_counts: [],
    };
}

export function provideSearchFilters(): SearchFilters {
    const filters = createSearchFilters();
    provide(SEARCH_FILTERS_KEY, filters);
    return filters;
}

export function useSearchFilters(): SearchFilters {
    const filters = inject(SEARCH_FILTERS_KEY);

    if (!filters) {
        throw new Error(
            "a parent component must call provideSearchFilters before using useSearchFilters in a child component",
        );
    }

    return filters;
}
