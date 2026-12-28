<script setup lang="ts">
import {
    computed,
    defineAsyncComponent,
    onMounted,
    provide,
    ref,
    useTemplateRef,
    watch,
    watchEffect,
} from "vue";
import dayjs from "dayjs";
import { useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Splitter from "openvue/splitter";
import SplitterPanel from "openvue/splitterpanel";
import Toast from "openvue/toast";

import SearchNavLinks from "@/arches_search/components/SearchNavLinks/SearchNavLinks.vue";
import ResultPanelOverlay from "@/arches_search/ResultPanels/ResultPanelOverlay.vue";
import SearchResults from "@/arches_search/SearchResults/SearchResults.vue";
import ActiveFilters from "@/arches_search/SimpleSearch/components/ActiveFilters.vue";
import AttributeFilters from "@/arches_search/SimpleSearch/components/attribute-filters/AttributeFilters.vue";
import ExportResultsPanel from "@/arches_search/SimpleSearch/components/ExportResultsPanel.vue";
import ResourceTypeFilter from "@/arches_search/SimpleSearch/components/ResourceTypeFilter.vue";
import ResultsToolbar from "@/arches_search/SimpleSearch/components/ResultsToolbar.vue";
import SavedSearchPanel from "@/arches_search/SimpleSearch/components/SavedSearchPanel.vue";
import SearchSummaryPanel from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/SearchSummaryPanel.vue";
import TermFilter from "@/arches_search/SimpleSearch/components/TermFilter/TermFilter.vue";
import MapFilterPanel from "@/arches_search/SimpleSearch/components/MapFilterPanel.vue";
import TimeFilter from "@/arches_search/SimpleSearch/components/TimeFilter/TimeFilter.vue";

import { useToast } from "openvue/usetoast";
import {
    getAdvancedSearchFacets,
    getGraphs,
} from "@/arches_search/AdvancedSearch/api.ts";
import {
    GraphScopeToken,
    LogicToken,
} from "@/arches_search/AdvancedSearch/types.ts";
import { groupFacetsByDatatype } from "@/arches_search/AdvancedSearch/utils/facets.ts";
import { operatorDisplayLabel } from "@/arches_search/AdvancedSearch/utils/operator-explanations.ts";
import { routeNames } from "@/arches_search/routes.ts";
import { formatAttributeFilterValue } from "@/arches_search/SimpleSearch/components/attribute-filters/registry.ts";
import { useSearchFilters } from "@/arches_search/SimpleSearch/composables/useSearchFilters.ts";
import {
    ACTIVE_FILTER_KIND_ATTRIBUTE,
    ACTIVE_FILTER_KIND_MAP,
    ACTIVE_FILTER_KIND_RESOURCE_TYPE,
    ACTIVE_FILTER_KIND_TIME,
    ADVANCED_QUERY_KEY,
    EXPORT_STATE_IDLE,
    TERM_FILTER_KEY,
    TIME_FILTER_QUERY_KEY,
} from "@/arches_search/SimpleSearch/types.ts";
import { useResultCountChange } from "@/arches_search/SimpleSearch/composables/useResultCountChange.ts";
import { useResultsExport } from "@/arches_search/SimpleSearch/composables/useResultsExport.ts";
import { provideResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";
import { useSidePanel } from "@/arches_search/SimpleSearch/composables/useSidePanel.ts";
import { provideSearchMapExpandTarget } from "@/arches_search/SimpleSearch/composables/useSearchMapExpandTarget.ts";
import {
    provideSearchHere,
    toAreaFilterFeatures,
} from "@/arches_search/SimpleSearch/composables/useSearchHere.ts";
import { applyPendingSearch } from "@/arches_search/SimpleSearch/utils/apply-pending-search.ts";
import {
    sortDirectionForSpecs,
    sortFieldForSpecs,
    sortSpecForField,
} from "@/arches_search/SimpleSearch/utils/results-sort.ts";
import { parseSearchDefinition } from "@/arches_search/SimpleSearch/utils/search-definition.ts";
import { usePendingSearchStore } from "@/arches_search/stores/usePendingSearchStore.ts";
import { parseStoredDate } from "@/arches_search/SimpleSearch/components/TimeFilter/date-utils.ts";

import type { FeatureCollection, Geometry } from "geojson";
import type {
    AdvancedSearchFacet,
    GraphModel,
    LiteralClause,
} from "@/arches_search/AdvancedSearch/types.ts";
import type {
    ActiveFilter,
    ExportRequest,
    NodeFilterConfigNode,
    ResultsSortDirection,
    ResultsSortField,
    SavedSearchPanelTab,
    SearchDefinition,
} from "@/arches_search/SimpleSearch/types.ts";
import type { SearchSavedEvent } from "@/arches_search/SimpleSearch/components/SavedSearchPanel.vue";
import type { DroppedFilters } from "@/arches_search/SimpleSearch/composables/useSearchFilters.ts";

// Kept out of the search page's own code, as most visits never open it and it
// brings a graph library with it
const RelationshipGraph = defineAsyncComponent(
    () => import("@/arches_search/RelationshipGraph/RelationshipGraph.vue"),
);

const INITIAL_RESULTS_PAGE = 1;
const RESULTS_PANEL_MIN_SIZE = 20;
const UNREPRESENTED_QUERIES_FILTER_ID = "unrepresentedQueries";
const TIME_FILTER_OPERATOR_RANGE = "BETWEEN";
// EDTF fields offer every date operator, so its labels cover both.
const TIME_FILTER_LABEL_DATATYPE = "edtf";
const TIME_FILTER_CHIP_DATE_FORMAT = "MMM D, YYYY";
const DROPPED_FILTERS_TOAST_GROUP = "dropped-filters";
// Long enough to read the explanation and reach Undo. The toast also pauses
// while the pointer is over it.
const DROPPED_FILTERS_TOAST_LIFE_MS = 10000;
// The Your search card's two ways into the Saved searches panel
const SAVE_SEARCH_TAB: SavedSearchPanelTab = "save";
const SEARCH_LIBRARY_TAB: SavedSearchPanelTab = "mine";

const { $gettext, $ngettext } = useGettext();
const toast = useToast();
const router = useRouter();

const {
    activeFilters,
    activeGraphs,
    advancedQuery,
    applySearchDefinition,
    attributeFilterValues,
    clearAll,
    clearAttributeFilter,
    clearMapFilter,
    clearQuery,
    getExportPayload,
    getSearchDefinition,
    isLoadingNewResults,
    isSearching,
    mapFilter,
    nodeFilterConfigNodes,
    queries,
    savedSearchName,
    markSearchSaved,
    search,
    searchResults,
    setAdvancedQuery,
    setAttributeFilter,
    setGraphsBySlug,
    setMapFilter,
    setQuery,
    setSort,
    setTermFilter,
    singleActiveGraph,
    sort,
    toggleGraph,
    droppedFilters,
    restoreDroppedFilters,
    unrepresentedQueryKeys,
} = useSearchFilters();

const {
    isIdle,
    isAttributeFiltersActive,
    isAttributeFiltersOpen,
    isMapFilterActive,
    isMapFilterOpen,
    isSavedSearchesActive,
    isSavedSearchesOpen,
    isExportResultsActive,
    isExportResultsOpen,
    isTimeFilterActive,
    isTimeFilterOpen,
    isRelatedResourcesOpen,
    relatedResources,
    resultPanelHost,
    resultsPanelSize,
    visibleSidePanelSize,
    sidePanelMinSize,
    sidePanelContentClass,
    sidePanelStyle,
    closeSidePanel,
    removeRelatedResource,
    setRelatedResourcesGraphVisible,
    onToggleAttributeFilters,
    onToggleMapFilter,
    onToggleExportResults,
    onToggleTimeFilter,
    openAttributeFilters,
    openMapFilter,
    openSavedSearches,
    openTimeFilter,
    onSplitterResizeStart,
    onSplitterResize,
    onSplitterResizeEnd,
} = useSidePanel();
const { exportState, exportResults } = useResultsExport();
const mapFilterPanel =
    useTemplateRef<InstanceType<typeof MapFilterPanel>>("mapFilterPanel");
const mapExpandTarget = useTemplateRef<HTMLDivElement>("mapExpandTarget");
provideSearchMapExpandTarget(mapExpandTarget);
const resultsMapSelection = provideResultsMapSelection({
    openMap: openMapToView,
});
provideSearchHere(searchHere);

const graphModels = ref<GraphModel[]>([]);
// Set each time the map opens: Map Tools opens with it when the user asked to
// filter by area (the Filter link, editing an area), and stays closed when
// they opened the map to look (the Map button, "Show on map").
const shouldOpenMapTools = ref(false);
// Counts saved searches opened: each is a new starting point for "narrowed
// from", while saving the current search under a name is not
const savedSearchOpenCount = ref(0);
// The tab the Saved searches panel opens on. Opened as the search library,
// it lists saved searches only, without the tab that saves this one.
const savedSearchPanelTab = ref<SavedSearchPanelTab>(SAVE_SEARCH_TAB);
// The time filter's operators, provided under the key Advanced Search uses.
const datatypesToAdvancedSearchFacets = ref<
    Record<string, AdvancedSearchFacet[]>
>({});
provide("datatypesToAdvancedSearchFacets", datatypesToAdvancedSearchFacets);

const searchDefinition = computed<SearchDefinition>(() =>
    getSearchDefinition(),
);

// What was searched for, without the order: a new sort finds the same results
const searchCriteriaKey = computed<string>(() => {
    const { sort: _sort, ...criteria } = searchDefinition.value;
    return JSON.stringify(criteria);
});

const { previousResultCount } = useResultCountChange({
    criteriaKey: searchCriteriaKey,
    resultCount: computed(() => searchResults.value.pagination.total_results),
    isSearching,
    startingPointKey: computed(() => String(savedSearchOpenCount.value)),
});

const sortField = computed<ResultsSortField>(() =>
    sortFieldForSpecs(sort.value),
);

const sortDirection = computed<ResultsSortDirection>(() =>
    sortDirectionForSpecs(sort.value),
);

// Null keeps the panel's own title, Save Search
const savedSearchPanelTitle = computed<string | null>(() =>
    savedSearchPanelTab.value === SEARCH_LIBRARY_TAB
        ? $gettext("Search Library")
        : null,
);

const isSingleGraphSelected = computed<boolean>(
    () => singleActiveGraph.value !== null,
);

const activeGraphId = computed<string | null>(
    () => singleActiveGraph.value?.id ?? null,
);

const activeGraphLabel = computed<string | null>(
    () => singleActiveGraph.value?.label ?? null,
);

const filterableNodeFilterConfigNodes = computed<NodeFilterConfigNode[]>(() =>
    nodeFilterConfigNodes.value.filter(
        (node: NodeFilterConfigNode) => node.filterable,
    ),
);

const sortableNodeFilterConfigNodes = computed<NodeFilterConfigNode[]>(() =>
    nodeFilterConfigNodes.value.filter(
        (node: NodeFilterConfigNode) => node.sortable,
    ),
);

const activeGraphSlug = computed<string | null>(
    () => singleActiveGraph.value?.slug ?? null,
);

const timeFilterQuery = computed(
    () => queries.value.get(TIME_FILTER_QUERY_KEY) ?? null,
);

const timeFilterClauses = computed<LiteralClause[]>(
    () => timeFilterQuery.value?.clauses ?? [],
);

const hasTimeFilter = computed<boolean>(
    () => timeFilterClauses.value.length > 0,
);

// The chip row surfaces every active filter, but only term/resource-type
// filters live in the always-visible top bar — time/map/attribute filters
// live behind the collapsible side panel, so their chips get an onEdit that
// reopens it (openXFilter, not onToggleXFilter — a toggle would close an
// already-open panel instead of keeping it open for editing).
const resourceTypeActiveFilters = computed<ActiveFilter[]>(() =>
    activeGraphs.value.map((graph) => {
        const graphModel = graphModels.value.find(
            (candidate) => candidate.graphid === graph.id,
        );

        return {
            id: `resourceType:${graph.id}`,
            text: graphModel?.name ?? graph.label,
            clear: () => toggleGraph(graph),
            inverted: false,
            kind: ACTIVE_FILTER_KIND_RESOURCE_TYPE,
            category: $gettext("Type"),
            icon: graphModel?.iconclass ?? graph.icon,
        };
    }),
);

const timeActiveFilter = computed<ActiveFilter | null>(() => {
    const clause = timeFilterClauses.value[0];
    if (!clause) {
        return null;
    }

    return {
        id: TIME_FILTER_QUERY_KEY,
        text: formatTimeFilterLabel(clause),
        clear: onRemoveTimeFilter,
        inverted: false,
        kind: ACTIVE_FILTER_KIND_TIME,
        category: $gettext("Date"),
        icon: "pi pi-clock",
        onEdit: openTimeFilter,
    };
});

const mapActiveFilter = computed<ActiveFilter | null>(() => {
    const featureCount = mapFilter.value?.features.length ?? 0;
    if (featureCount === 0) {
        return null;
    }

    return {
        id: "mapFilter",
        text: $gettext("%{count} area(s) selected", {
            count: String(featureCount),
        }),
        clear: onRemoveMapFilter,
        inverted: false,
        kind: ACTIVE_FILTER_KIND_MAP,
        category: $gettext("Area"),
        icon: "pi pi-map",
        onEdit: openMapToFilter,
    };
});

const attributeActiveFilters = computed<ActiveFilter[]>(() => {
    return nodeFilterConfigNodes.value.flatMap((node) => {
        if (!queries.value.has(node.node_alias)) {
            return [];
        }

        const text = formatAttributeFilterValue(
            node,
            attributeFilterValues.value[node.node_alias],
            $gettext,
        );
        if (!text) {
            return [];
        }

        return [
            {
                id: node.node_alias,
                text,
                clear: () => clearAttributeFilter(node.node_alias),
                inverted: false,
                kind: ACTIVE_FILTER_KIND_ATTRIBUTE,
                category: node.label,
                icon: "pi pi-filter",
                onEdit: openAttributeFilters,
            },
        ];
    });
});

const unrepresentedQueriesActiveFilter = computed<ActiveFilter | null>(() => {
    if (unrepresentedQueryKeys.value.length === 0) {
        return null;
    }

    return {
        id: UNREPRESENTED_QUERIES_FILTER_ID,
        text: savedSearchName.value ?? $gettext("Saved filters"),
        clear: () => {
            for (const filterKey of unrepresentedQueryKeys.value) {
                clearQuery(filterKey);
            }
        },
        inverted: false,
        kind: ACTIVE_FILTER_KIND_ATTRIBUTE,
        category: $gettext("Saved search"),
        icon: "pi pi-bookmark",
    };
});

const advancedQueryActiveFilter = computed<ActiveFilter | null>(() => {
    const appliedQuery = advancedQuery.value;
    if (!appliedQuery) {
        return null;
    }

    const graphName =
        graphModels.value.find(
            (graphModel) => graphModel.slug === appliedQuery.graph_slug,
        )?.name ?? appliedQuery.graph_slug;
    const isModelSearched =
        activeGraphs.value.length === 0 ||
        activeGraphs.value.some(
            (graph) => graph.slug === appliedQuery.graph_slug,
        );

    let inactiveNote: string | undefined;
    if (!isModelSearched) {
        inactiveNote = $gettext(
            "Not applied while %{model} is not selected. Select it to apply the advanced query.",
            { model: graphName },
        );
    }

    return {
        id: ADVANCED_QUERY_KEY,
        text: graphName,
        clear: () => setAdvancedQuery(null),
        inverted: false,
        kind: ACTIVE_FILTER_KIND_ATTRIBUTE,
        category: $gettext("Advanced search"),
        icon: "pi pi-sliders-h",
        onEdit: openAdvancedSearch,
        inactiveNote,
    };
});

const allActiveFilters = computed<ActiveFilter[]>(() =>
    [
        ...activeFilters.value,
        ...resourceTypeActiveFilters.value,
        timeActiveFilter.value,
        mapActiveFilter.value,
        ...attributeActiveFilters.value,
        unrepresentedQueriesActiveFilter.value,
        advancedQueryActiveFilter.value,
    ].filter(
        (activeFilter): activeFilter is ActiveFilter => activeFilter !== null,
    ),
);

// A selection belongs to the map (from "Show on map" or a map popup). A
// report open over the map leaves it open, so this runs once both are closed.
watch(isMapFilterOpen, (isOpen) => {
    if (!isOpen) {
        resultsMapSelection.clear();
    }
});

watch(isExportResultsOpen, (isOpen) => {
    if (!isOpen) {
        exportState.value = EXPORT_STATE_IDLE;
    }
});

// Attribute and time filters are single-graph features, so their panels
// close once more or fewer than one resource model is selected.
watch(droppedFilters, (dropped) => {
    toast.removeGroup(DROPPED_FILTERS_TOAST_GROUP);
    if (!dropped) {
        return;
    }
    toast.add({
        group: DROPPED_FILTERS_TOAST_GROUP,
        severity: "info",
        life: DROPPED_FILTERS_TOAST_LIFE_MS,
        summary: droppedFiltersSummary(dropped),
        detail: droppedFiltersExplanation(dropped),
    });
});

watch(singleActiveGraph, (graph) => {
    if (graph) {
        return;
    }
    if (isTimeFilterOpen.value || isAttributeFiltersOpen.value) {
        closeSidePanel();
    }
});

watchEffect(() => {
    void initializeSearch();
});

watchEffect(() => {
    void fetchOperatorFacets();
});

onMounted(() => {
    const pendingSearch = usePendingSearchStore().consume();
    if (pendingSearch) {
        applyPendingSearch(pendingSearch, {
            applySearchDefinition: applySavedSearch,
            clearAll,
            openMapFilter: openMapToView,
            setGraphsBySlug,
            setMapFilter,
            setTermFilter,
        });
    }
});

function onExportResults(exportRequest: ExportRequest): void {
    void exportResults({ ...getExportPayload(), exportRequest });
}

async function initializeSearch(): Promise<void> {
    try {
        await loadGraphModels();
        search(INITIAL_RESULTS_PAGE);
    } catch (err) {
        console.error("[SimpleSearch] error initializing search:", err);
    }
}

async function loadGraphModels(): Promise<void> {
    try {
        graphModels.value = await getGraphs();
    } catch {
        graphModels.value = [];
    }
}

function onRequestPage(page: number): void {
    search(page);
}

function onSortFieldUpdate(nextField: ResultsSortField | null): void {
    setSort(
        sortSpecForField(nextField, sortDirection.value, activeGraphSlug.value),
    );
}

function onSortDirectionUpdate(nextDirection: ResultsSortDirection): void {
    setSort(
        sortSpecForField(sortField.value, nextDirection, activeGraphSlug.value),
    );
}

function onTimeFilterUpdate(clauses: LiteralClause[]): void {
    const graphSlug = activeGraphSlug.value;
    if (!graphSlug || clauses.length === 0) {
        clearQuery(TIME_FILTER_QUERY_KEY);
        return;
    }

    setQuery(TIME_FILTER_QUERY_KEY, {
        graph_slug: graphSlug,
        scope: GraphScopeToken.RESOURCE,
        logic: LogicToken.OR,
        clauses,
        groups: [],
        aggregations: [],
        relationship: null,
    });
}

function onRemoveTimeFilter(): void {
    closeSidePanel();
    clearQuery(TIME_FILTER_QUERY_KEY);
}

// "Search here" in a map popup adds the geometry the user clicked on as
// another area to filter by, and opens the map's Filters panel to show it
function searchHere(geometry: Geometry): void {
    setMapFilter({
        type: "FeatureCollection",
        features: [
            ...(mapFilter.value?.features ?? []),
            ...toAreaFilterFeatures(geometry),
        ],
    });
    openMapToFilter();
}

// The toolbar's Map button opens the map to look at the results
function onToggleMap(): void {
    shouldOpenMapTools.value = false;
    onToggleMapFilter();
}

function openMapToFilter(): void {
    shouldOpenMapTools.value = true;
    if (isMapFilterActive.value) {
        mapFilterPanel.value?.openMapTools();
        return;
    }
    openMapFilter();
}

// "Show on map" and saved searches with an area: the user wants to see
// results, so Map Tools stays out of the way.
function openMapToView(): void {
    shouldOpenMapTools.value = false;
    openMapFilter();
}

function onMapFilterUpdate(featureCollection: FeatureCollection): void {
    setMapFilter(featureCollection);
}

function onRemoveMapFilter(): void {
    clearMapFilter();
}

// Without them the time filter offers only its date range, which needs no
// list, so a failure is not reported.
async function fetchOperatorFacets(): Promise<void> {
    try {
        datatypesToAdvancedSearchFacets.value = groupFacetsByDatatype(
            await getAdvancedSearchFacets(),
        );
    } catch {
        datatypesToAdvancedSearchFacets.value = {};
    }
}

// A date as "Jan 1, 2025"; EDTF a date parser cannot read ("1940?") as typed.
function formatTimeFilterValue(value: unknown): string {
    const date = parseStoredDate(value);
    if (date && /^-?\d{4}-\d{2}-\d{2}$/.test(String(value))) {
        return dayjs(date).format(TIME_FILTER_CHIP_DATE_FORMAT);
    }
    return String(value ?? "");
}

function formatTimeFilterValues(clause: LiteralClause): string {
    const [fromValue, toValue] = clause.operands.map((operand) =>
        formatTimeFilterValue(operand.value),
    );
    if (toValue === undefined || toValue === fromValue) {
        return fromValue ?? "";
    }
    return `${fromValue} – ${toValue}`;
}

// The range reads as its dates alone; any other operator leads with its
// label: "is before Jan 1, 1950", "has any value".
function formatTimeFilterLabel(clause: LiteralClause): string {
    const valuesText = formatTimeFilterValues(clause);
    if (!clause.operator || clause.operator === TIME_FILTER_OPERATOR_RANGE) {
        return valuesText;
    }
    const operatorLabel = operatorDisplayLabel(
        TIME_FILTER_LABEL_DATATYPE,
        datatypesToAdvancedSearchFacets.value[TIME_FILTER_LABEL_DATATYPE] ?? [],
        clause.operator,
        $gettext,
    );
    if (!valuesText) {
        return operatorLabel;
    }
    return $gettext("%{operator} %{dates}", {
        operator: operatorLabel,
        dates: valuesText,
    });
}

function droppedFiltersSummary(dropped: DroppedFilters): string {
    if (dropped.hasTimeFilter && dropped.attributeFilterCount > 0) {
        return $gettext("Date and attribute filters removed");
    }
    if (dropped.hasTimeFilter) {
        return $gettext("Date filter removed");
    }
    return $ngettext(
        "Attribute filter removed",
        "%{count} attribute filters removed",
        dropped.attributeFilterCount,
        { count: String(dropped.attributeFilterCount) },
    );
}

// Why the filters went: each resource type has its own date and attribute
// fields, so these filters can only work within one type.
function droppedFiltersExplanation(dropped: DroppedFilters): string {
    if (dropped.nextGraphCount > 1) {
        return $gettext(
            "Date and attribute filters work within one resource type, because each type has its own fields. They were removed when you added another type to the results.",
        );
    }
    if (dropped.nextGraphCount === 0) {
        return $gettext(
            "Date and attribute filters work within one resource type, because each type has its own fields. They were removed when you selected all types.",
        );
    }
    return $gettext(
        "Date and attribute filters work within one resource type, because each type has its own fields. They were removed when you switched to another type.",
    );
}

function onUndoDroppedFilters(): void {
    toast.removeGroup(DROPPED_FILTERS_TOAST_GROUP);
    void restoreDroppedFilters();
}

function openAdvancedSearch(): void {
    void router.push({ name: routeNames.advancedSearch });
}

function onSaveSearch(): void {
    savedSearchPanelTab.value = SAVE_SEARCH_TAB;
    openSavedSearches();
}

function onOpenSearchLibrary(): void {
    savedSearchPanelTab.value = SEARCH_LIBRARY_TAB;
    openSavedSearches();
}

function onSearchSaved({
    name,
    description,
    definition,
}: SearchSavedEvent): void {
    markSearchSaved(name, definition, description);
}

async function onRunSavedQuery(
    queryDefinition: Record<string, unknown>,
    searchName: string,
    searchDescription: string,
): Promise<void> {
    await applySavedSearch(
        parseSearchDefinition(queryDefinition),
        searchName,
        searchDescription,
    );
}

async function applySavedSearch(
    definition: SearchDefinition,
    searchName: string | null,
    searchDescription: string | null = null,
): Promise<void> {
    savedSearchOpenCount.value += 1;
    try {
        await applySearchDefinition(definition, searchName, searchDescription);
    } catch (error) {
        toast.add({
            severity: "error",
            life: 5000,
            summary: $gettext("The saved search could not be opened."),
            detail: (error as Error).message,
        });
    }
}
</script>

<template>
    <div class="simple-search">
        <TermFilter :filter-key="TERM_FILTER_KEY">
            <template #actions>
                <SearchNavLinks />
            </template>
        </TermFilter>

        <ResourceTypeFilter />

        <ActiveFilters
            :active-filters="allActiveFilters"
            @clear-all="clearAll"
        />

        <div class="body">
            <Splitter
                class="splitter"
                @resizestart="onSplitterResizeStart"
                @resize="onSplitterResize"
                @resizeend="onSplitterResizeEnd"
            >
                <SplitterPanel
                    class="results-pane"
                    :size="resultsPanelSize"
                    :min-size="RESULTS_PANEL_MIN_SIZE"
                >
                    <ResultsToolbar
                        :total-results="searchResults.pagination.total_results"
                        :is-searching="isLoadingNewResults"
                        :sort-field="sortField"
                        :sort-direction="sortDirection"
                        :sortable-nodes="sortableNodeFilterConfigNodes"
                        :show-filters="isAttributeFiltersOpen"
                        :show-map="isMapFilterOpen"
                        :has-map-filter="mapFilter !== null"
                        :show-time="isTimeFilterOpen"
                        :has-time-filter="hasTimeFilter"
                        :show-saved-searches="isSavedSearchesOpen"
                        :show-export-results="isExportResultsOpen"
                        :hide-filters-button="!isSingleGraphSelected"
                        :hide-time-button="!isSingleGraphSelected"
                        :hide-save-search-button="true"
                        @update:sort-field="onSortFieldUpdate"
                        @update:sort-direction="onSortDirectionUpdate"
                        @toggle-filters="onToggleAttributeFilters"
                        @toggle-map="onToggleMap"
                        @toggle-time="onToggleTimeFilter"
                        @toggle-export-results="onToggleExportResults"
                    />
                    <SearchResults
                        :results="searchResults"
                        :is-searching="isSearching"
                        :is-loading-new-results="isLoadingNewResults"
                        :graph-models="graphModels"
                        @request-page="onRequestPage"
                    />
                </SplitterPanel>

                <SplitterPanel
                    class="side-panel"
                    :size="visibleSidePanelSize"
                    :min-size="sidePanelMinSize"
                    :style="sidePanelStyle"
                >
                    <div
                        class="side-panel-content"
                        :class="sidePanelContentClass"
                    >
                        <MapFilterPanel
                            v-show="isMapFilterActive"
                            ref="mapFilterPanel"
                            :model-value="mapFilter"
                            :is-visible="isMapFilterActive"
                            :open-tools-on-show="shouldOpenMapTools"
                            @update:model-value="onMapFilterUpdate"
                            @remove="onRemoveMapFilter"
                            @close="closeSidePanel()"
                        />
                        <RelationshipGraph
                            v-if="isRelatedResourcesOpen"
                            :resources="relatedResources"
                            @remove-resource="removeRelatedResource"
                            @graph-visibility-change="
                                setRelatedResourcesGraphVisible
                            "
                            @close="closeSidePanel()"
                        />
                        <TimeFilter
                            v-else-if="isTimeFilterActive"
                            :graph-slug="activeGraphSlug"
                            :graph-id="activeGraphId"
                            :graph-label="activeGraphLabel"
                            :model-value="timeFilterClauses"
                            @update:model-value="onTimeFilterUpdate"
                            @remove="onRemoveTimeFilter"
                            @close="closeSidePanel()"
                        />
                        <AttributeFilters
                            v-else-if="isAttributeFiltersActive"
                            :nodes="filterableNodeFilterConfigNodes"
                            :values="attributeFilterValues"
                            @update:value="setAttributeFilter"
                            @close="closeSidePanel()"
                        />
                        <SavedSearchPanel
                            v-else-if="isSavedSearchesActive"
                            :definition-to-save="searchDefinition"
                            :shows-advanced-tag="true"
                            :initial-tab="savedSearchPanelTab"
                            :title="savedSearchPanelTitle"
                            :should-show-save-tab="
                                savedSearchPanelTab === SAVE_SEARCH_TAB
                            "
                            @run-query="onRunSavedQuery"
                            @search-saved="onSearchSaved"
                            @close="closeSidePanel()"
                        />
                        <ExportResultsPanel
                            v-else-if="isExportResultsActive"
                            :has-single-graph="isSingleGraphSelected"
                            :export-state="exportState"
                            :result-count="
                                searchResults.pagination.total_results
                            "
                            @export="onExportResults"
                            @close="closeSidePanel()"
                        />
                        <SearchSummaryPanel
                            v-else-if="isIdle"
                            :active-filters="allActiveFilters"
                            :graph-models="graphModels"
                            :previous-result-count="previousResultCount"
                            @clear-filters="clearAll"
                            @save-search="onSaveSearch"
                            @open-search-library="onOpenSearchLibrary"
                            @filter-by-area="openMapToFilter"
                        />
                    </div>
                    <ResultPanelOverlay :host="resultPanelHost" />
                </SplitterPanel>
            </Splitter>
            <div
                ref="mapExpandTarget"
                class="map-expand-target"
            />
        </div>
    </div>

    <Toast />
    <Toast
        class="dropped-filters-toast"
        :group="DROPPED_FILTERS_TOAST_GROUP"
    >
        <template #message="{ message }">
            <div class="dropped-filters-toast-content">
                <span class="dropped-filters-toast-summary">
                    {{ message.summary }}
                </span>
                <p class="dropped-filters-toast-detail">
                    {{ message.detail }}
                </p>
                <Button
                    class="dropped-filters-toast-undo"
                    icon="pi pi-undo"
                    :label="$gettext('Undo')"
                    @click="onUndoDroppedFilters"
                />
            </div>
        </template>
    </Toast>
</template>

<style scoped>
.dropped-filters-toast-content {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.6rem;
}

.dropped-filters-toast-content .dropped-filters-toast-summary {
    font-size: 1.3rem;
    font-weight: 600;
}

.dropped-filters-toast-content .dropped-filters-toast-detail {
    margin: 0;
    font-size: 1.3rem;
    line-height: 1.45;
}

/* The page's primary button, so the one action stands out on the toast. */
.dropped-filters-toast-content .dropped-filters-toast-undo {
    margin-block-start: 0.4rem;
    padding-block: 0.6rem;
    padding-inline: 1.6rem;
    font-size: 1.3rem;
    font-weight: 600;
    border-radius: 0.2rem;
}

.simple-search {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    font-size: var(--p-arches-search-font-size);
}

.simple-search .body {
    position: relative;
    display: flex;
    flex: 1;
    min-block-size: 0;
    overflow: hidden;
}

/* An expanded map covers the results and side panel, below the search bar */
.simple-search .body .map-expand-target {
    position: absolute;
    inset: 0;
    z-index: 3;
    pointer-events: none;
}

.simple-search .splitter {
    flex: 1;
    min-block-size: 0;
    overflow: hidden;
    border-radius: 0;
}

.simple-search .results-pane {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    min-inline-size: 0;
    background-color: var(--p-content-background);
}

/* Positioned for the result panel overlay that slides in over it */
.simple-search .side-panel {
    position: relative;
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

.simple-search .side-panel-content {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-inline-size: 20rem;
    overflow-y: auto;
    background-color: var(--arches-search-page-bg);
    opacity: 0;
    translate: 1.25rem 0;
    transition:
        opacity 180ms ease,
        translate 240ms ease;
}

.simple-search .side-panel-content.side-panel-content-open {
    opacity: 1;
    translate: 0 0;
    border-inline-start: 0.1rem solid var(--p-content-border-color);
}

.simple-search .splitter :deep(.p-splitter-gutter) {
    background: var(--p-content-border-color);
    transition: background 0.12s;
}

.simple-search .splitter :deep(.p-splitter-gutter:hover),
.simple-search .splitter :deep(.p-splitter-gutter-handle:hover) {
    background: var(--p-primary-color);
}
</style>
