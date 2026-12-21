<script setup lang="ts">
import {
    computed,
    defineAsyncComponent,
    provide,
    ref,
    watch,
    watchEffect,
} from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";
import Skeleton from "openvue/skeleton";
import Splitter from "openvue/splitter";
import SplitterPanel from "openvue/splitterpanel";
import Toast from "openvue/toast";

import AdvancedSearchHelp from "@/arches_search/AdvancedSearch/components/AdvancedSearchHelp.vue";
import OperandPanel from "@/arches_search/AdvancedSearch/components/OperandPanel/OperandPanel.vue";
import PayloadAnalyzer from "@/arches_search/AdvancedSearch/components/PayloadAnalyzer/PayloadAnalyzer.vue";
import QueryBuilder from "@/arches_search/AdvancedSearch/components/QueryBuilder/QueryBuilder.vue";
import ResourceTypeChooser from "@/arches_search/AdvancedSearch/components/ResourceTypeChooser/ResourceTypeChooser.vue";
import ResultPanelOverlay from "@/arches_search/ResultPanels/ResultPanelOverlay.vue";
import SearchResults from "@/arches_search/SearchResults/SearchResults.vue";
import ExportResultsPanel from "@/arches_search/SimpleSearch/components/ExportResultsPanel.vue";
import ResultsToolbar from "@/arches_search/SimpleSearch/components/ResultsToolbar.vue";
import SavedSearchPanel from "@/arches_search/SimpleSearch/components/SavedSearchPanel.vue";

import { useToast } from "openvue/usetoast";
import {
    getAdvancedSearchFacets,
    getAdvancedSearchOperandComponents,
    getGraphs,
    getNodesForGraphId as fetchNodesForGraphId,
    getRelatableNodesTreeForGraphId as fetchRelatableNodesTreeForGraphId,
    getRelatableNodesTreeForGraphPair as fetchRelatableNodesTreeForGraphPair,
} from "@/arches_search/AdvancedSearch/api.ts";
import { provideQueryBuilder } from "@/arches_search/AdvancedSearch/composables/useQueryBuilder.ts";
import { getFromCache } from "@/arches_search/AdvancedSearch/utils/async-cache.ts";
import { groupFacetsByDatatype } from "@/arches_search/AdvancedSearch/utils/facets.ts";
import {
    createSearchMVTContext,
    fetchSearchResults,
    searchMVTTileUrl,
} from "@/arches_search/SimpleSearch/api.ts";
import { provideResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";
import { useSearchFilters } from "@/arches_search/SimpleSearch/composables/useSearchFilters.ts";
import { useResultsExport } from "@/arches_search/SimpleSearch/composables/useResultsExport.ts";
import { useSidePanel } from "@/arches_search/SimpleSearch/composables/useSidePanel.ts";
import {
    sortDirectionForSpecs,
    sortFieldForSpecs,
    sortSpecForField,
} from "@/arches_search/SimpleSearch/utils/results-sort.ts";
import {
    buildAdvancedSearchDefinition,
    parseSearchDefinition,
} from "@/arches_search/SimpleSearch/utils/search-definition.ts";

import type {
    AdvancedSearchFacet,
    AdvancedSearchOperandComponent,
    GraphModel,
    GroupPayload,
    Node,
    RelatableNodesTreeForGraphPairResponse,
    RelatableNodesTreeResponse,
    SearchResults as SearchResultsPayload,
} from "@/arches_search/AdvancedSearch/types.ts";
import type {
    ExportRequest,
    LocationSummary,
    ResultsSortDirection,
    ResultsSortField,
    SearchDefinition,
    SortSpec,
} from "@/arches_search/SimpleSearch/types.ts";
import type { SelectResourceTypeEvent } from "@/arches_search/components/ResourceTypeGrid/ResourceTypeGrid.vue";

// Kept out of the search page's own code, as most visits never open it and it
// brings a graph library with it
const RelationshipGraph = defineAsyncComponent(
    () => import("@/arches_search/RelationshipGraph/RelationshipGraph.vue"),
);
// Brings the map library, and only loads once the results map is opened
const ResultsMap = defineAsyncComponent(
    () =>
        import(
            "@/arches_search/AdvancedSearch/components/ResultsMap/ResultsMap.vue"
        ),
);
// Draws with the same graph library, so it is kept out the same way
const ModelRelationshipsPanel = defineAsyncComponent(
    () =>
        import(
            "@/arches_search/AdvancedSearch/components/ModelRelationshipsPanel/ModelRelationshipsPanel.vue"
        ),
);

const FIRST_RESULTS_PAGE = 1;
const DATATYPE_GEOJSON = "geojson-feature-collection";
const RESULTS_VIEW_LIST = "list" as const;
const RESULTS_VIEW_MAP = "map" as const;
const RESULTS_PANEL_MIN_SIZE = 20;

const { $gettext } = useGettext();
const toast = useToast();
const {
    advancedQuery,
    applyAdvancedQuery,
    applySearchDefinition,
    foldUnrepresentedQueriesIntoAdvancedQuery,
} = useSearchFilters();
const {
    isExportResultsOpen,
    isOperandPanelOpen,
    isRelatedResourcesOpen,
    isSavedSearchesOpen,
    relatedResources,
    resultPanelHost,
    resultsPanelSize,
    visibleSidePanelSize,
    sidePanelMinSize,
    sidePanelContentClass,
    sidePanelStyle,
    closeSidePanel,
    openOperandPanel,
    removeRelatedResource,
    setRelatedResourcesGraphVisible,
    onToggleExportResults,
    onToggleSavedSearches,
    onSplitterResizeStart,
    onSplitterResize,
    onSplitterResizeEnd,
} = useSidePanel();
const { exportState, exportResults } = useResultsExport();

const isLoading = ref(true);
const loadError = ref<Error | null>(null);
const graphs = ref<GraphModel[]>([]);
const datatypesToAdvancedSearchFacets = ref<
    Record<string, AdvancedSearchFacet[]>
>({});
const operandComponents = ref<AdvancedSearchOperandComponent[]>([]);
const graphIdToNodeCache = ref({});
const graphIdToRelatableNodesTreeCache = ref({});
const graphIdPairToRelatableNodesTreeCache = ref({});
const searchResults = ref<SearchResultsPayload | null>(null);
const searchResultsInstanceKey = ref(0);
const isSearching = ref(false);
const searchError = ref<Error | null>(null);
const searchedGraphSlug = ref<string | null>(null);
const sortSpecs = ref<SortSpec[]>([]);
const isDescribeVisible = ref(false);
// Whether the idle side panel shows the help instead of the relationships of
// the chosen model
const isHelpRequested = ref(false);
const resultsView = ref<typeof RESULTS_VIEW_LIST | typeof RESULTS_VIEW_MAP>(
    RESULTS_VIEW_LIST,
);
// The map is built the first time it is opened, then kept, so switching back
// and forth keeps its place
const hasOpenedResultsMap = ref(false);
const resultsMapTileUrl = ref<string | null>(null);
const resultsLocationSummary = ref<LocationSummary | null>(null);
const hasResultsMapFailed = ref(false);
// Whether the searched model has a location field at all; without one its
// records can never be drawn, so no map is offered
const searchedModelHasLocations = ref(false);
// Bumped on every map load, so a slow answer for an older search is dropped
let resultsMapLoadCount = 0;

provide("datatypesToAdvancedSearchFacets", datatypesToAdvancedSearchFacets);
provide("graphs", graphs);
provide("getNodesForGraphId", getNodesForGraphId);
provide("getRelatableNodesTreeForGraphId", getRelatableNodesTreeForGraphId);
provide("getRelatableNodesTreeForGraphPair", getRelatableNodesTreeForGraphPair);

const {
    root,
    prunedPayload,
    hasUnsearchedChanges,
    panelRowId,
    startQuery,
    closeRowPanel,
} = provideQueryBuilder({
    graphs,
    datatypesToAdvancedSearchFacets,
    operandComponents,
    getNodesForGraphId,
});

// Lets result cards offer "Show on map", which opens the results map
const resultsMapSelection = provideResultsMapSelection({
    openMap: showResultsMap,
});

// The models a query can start from, as the query builder offers them
const searchableGraphs = computed<GraphModel[]>(() =>
    graphs.value.filter((graph) => graph.isresource && graph.is_active),
);

const sortField = computed<ResultsSortField>(() =>
    sortFieldForSpecs(sortSpecs.value),
);

const sortDirection = computed<ResultsSortDirection>(() =>
    sortDirectionForSpecs(sortSpecs.value),
);

const resultCount = computed<number>(
    () => searchResults.value?.pagination.total_results ?? 0,
);

// A map of results needs results: before the first search there is nothing
// to show, and a map must not look like a place to start a query
const canShowResultsMap = computed<boolean>(
    () =>
        searchedModelHasLocations.value &&
        searchResults.value !== null &&
        searchError.value === null,
);

const definitionToSave = computed<SearchDefinition | null>(() => {
    if (!root.value) {
        return null;
    }
    return buildAdvancedSearchDefinition(
        root.value.graphSlug,
        prunedPayload.value,
        sortSpecs.value,
    );
});

watchEffect(async () => {
    try {
        isLoading.value = true;
        await Promise.all([
            fetchGraphs(),
            fetchFacets(),
            fetchOperandComponents(),
        ]);
        // The query applied when the page opens is searched once everything it
        // needs has loaded, so arriving from Simple Search shows its results
        // straight away. Filters Simple Search could not show are folded into
        // it first.
        foldUnrepresentedQueriesIntoAdvancedQuery();
        searchAppliedQuery();
    } catch (error) {
        loadError.value = error as Error;
    } finally {
        isLoading.value = false;
    }
});

watch(searchedGraphSlug, loadSearchedModelHasLocations, { immediate: true });

watch(canShowResultsMap, (canShow) => {
    if (!canShow) {
        showResultsList();
    }
});

watch(panelRowId, (rowId) => {
    if (rowId) {
        openOperandPanel();
        return;
    }
    if (isOperandPanelOpen.value) {
        closeSidePanel();
    }
});

watch(isOperandPanelOpen, (isOpen) => {
    if (!isOpen && panelRowId.value) {
        closeRowPanel();
    }
});

async function getNodesForGraphId(graphId: string): Promise<Node[]> {
    return await getFromCache(graphIdToNodeCache, graphId, async () => {
        const nodesMap = await fetchNodesForGraphId(graphId);
        return Object.values(nodesMap);
    });
}

async function getRelatableNodesTreeForGraphId(
    graphId: string,
): Promise<RelatableNodesTreeResponse> {
    return await getFromCache(graphIdToRelatableNodesTreeCache, graphId, () =>
        fetchRelatableNodesTreeForGraphId(graphId),
    );
}

async function getRelatableNodesTreeForGraphPair(
    graphId: string,
    otherGraphId: string,
): Promise<RelatableNodesTreeForGraphPairResponse> {
    return await getFromCache(
        graphIdPairToRelatableNodesTreeCache,
        `${graphId}::${otherGraphId}`,
        () => fetchRelatableNodesTreeForGraphPair(graphId, otherGraphId),
    );
}

async function fetchFacets(): Promise<void> {
    const facets: AdvancedSearchFacet[] = await getAdvancedSearchFacets();
    datatypesToAdvancedSearchFacets.value = groupFacetsByDatatype(facets);
}

async function fetchGraphs(): Promise<void> {
    graphs.value = await getGraphs();
}

async function fetchOperandComponents(): Promise<void> {
    operandComponents.value = await getAdvancedSearchOperandComponents();
}

async function performSearch(page: number): Promise<void> {
    if (!searchedGraphSlug.value) {
        return;
    }

    isSearching.value = true;
    searchError.value = null;
    const queries = advancedQuery.value ? [advancedQuery.value] : [];
    if (page === FIRST_RESULTS_PAGE) {
        void loadResultsMap(queries, searchedGraphSlug.value);
    }
    try {
        const results = await fetchSearchResults({
            queries,
            graphSlugs: [searchedGraphSlug.value],
            page,
            sort: sortSpecs.value,
        });

        if (page > FIRST_RESULTS_PAGE && searchResults.value) {
            searchResults.value = {
                ...results,
                resources: [
                    ...searchResults.value.resources,
                    ...results.resources,
                ],
            };
        } else {
            searchResultsInstanceKey.value += 1;
            searchResults.value = results;
        }
    } catch (error) {
        searchError.value = error as Error;
    } finally {
        isSearching.value = false;
    }
}

// The tiles and the count of results with a location come from one request,
// made beside the search so the list does not wait for it
async function loadResultsMap(
    queries: GroupPayload[],
    graphSlug: string,
): Promise<void> {
    const loadId = ++resultsMapLoadCount;
    hasResultsMapFailed.value = false;
    try {
        const context = await createSearchMVTContext({
            queries,
            graphSlugs: [graphSlug],
            includeLocationSummary: true,
        });
        if (loadId !== resultsMapLoadCount) return;
        resultsMapTileUrl.value = searchMVTTileUrl(context.context_id);
        resultsLocationSummary.value = context.location_summary ?? null;
    } catch (error) {
        if (loadId !== resultsMapLoadCount) return;
        console.error(error);
        resultsMapTileUrl.value = null;
        resultsLocationSummary.value = null;
        hasResultsMapFailed.value = true;
    }
}

function clearResultsMap(): void {
    resultsMapLoadCount++;
    resultsMapTileUrl.value = null;
    resultsLocationSummary.value = null;
    hasResultsMapFailed.value = false;
}

async function loadSearchedModelHasLocations(
    graphSlug: string | null,
): Promise<void> {
    const graph = graphs.value.find(
        (candidate) => candidate.slug === graphSlug,
    );
    if (!graph) {
        searchedModelHasLocations.value = false;
        return;
    }
    try {
        const nodes = await getNodesForGraphId(graph.graphid);
        if (searchedGraphSlug.value !== graphSlug) return;
        searchedModelHasLocations.value = nodes.some(
            (node) => node.datatype === DATATYPE_GEOJSON,
        );
    } catch {
        // Offered anyway: the map says so if it then finds nothing to draw
        searchedModelHasLocations.value = true;
    }
}

// A selection belongs to the map (from "Show on map" or a map popup), so the
// list shows no resource as selected
function showResultsList(): void {
    resultsView.value = RESULTS_VIEW_LIST;
    resultsMapSelection.focusRequest.value = null;
    resultsMapSelection.unpin();
    resultsMapSelection.selectedResourceId.value = null;
}

function showResultsMap(): void {
    if (!canShowResultsMap.value) return;
    hasOpenedResultsMap.value = true;
    resultsView.value = RESULTS_VIEW_MAP;
}

function searchAppliedQuery(): void {
    if (!advancedQuery.value) {
        return;
    }
    searchedGraphSlug.value = advancedQuery.value.graph_slug;
    void performSearch(FIRST_RESULTS_PAGE);
}

function onSearch(): void {
    if (!root.value) {
        return;
    }
    applyAdvancedQuery(prunedPayload.value);
    searchedGraphSlug.value = root.value.graphSlug;
    void performSearch(FIRST_RESULTS_PAGE);
}

// A query with no conditions finds every record of its model, so the first
// page of them is shown straight away, before any condition is added
function onSelectResourceType({ graphSlug }: SelectResourceTypeEvent): void {
    isHelpRequested.value = false;
    startQuery(graphSlug);
    searchNewModel();
}

// A sort chosen for the previous model may not apply to the new one
function searchNewModel(): void {
    sortSpecs.value = [];
    onSearch();
}

// Clears the conditions but keeps the model, as going back to the choice of
// model is a change of model, which the query builder offers on its own
function onClearAll(): void {
    if (root.value) {
        startQuery(root.value.graphSlug);
    }
    applyAdvancedQuery(null);
    searchedGraphSlug.value = null;
    searchResults.value = null;
    searchError.value = null;
    clearResultsMap();
}

function onSortFieldUpdate(nextField: ResultsSortField | null): void {
    sortSpecs.value = sortSpecForField(
        nextField,
        sortDirection.value,
        searchedGraphSlug.value,
    );
    void performSearch(FIRST_RESULTS_PAGE);
}

function onSortDirectionUpdate(nextDirection: ResultsSortDirection): void {
    sortSpecs.value = sortSpecForField(
        sortField.value,
        nextDirection,
        searchedGraphSlug.value,
    );
    void performSearch(FIRST_RESULTS_PAGE);
}

function onRequestPage(page: number): void {
    void performSearch(page);
}

async function onRunSavedQuery(
    queryDefinition: Record<string, unknown>,
    searchName: string,
): Promise<void> {
    isHelpRequested.value = false;
    const definition = parseSearchDefinition(queryDefinition);
    try {
        await applySearchDefinition(definition, searchName);
    } catch (error) {
        searchError.value = error as Error;
        return;
    }
    sortSpecs.value = definition.sort;

    if (!advancedQuery.value) {
        searchedGraphSlug.value = null;
        searchResults.value = null;
        clearResultsMap();
        toast.add({
            severity: "info",
            life: 5000,
            summary: $gettext("This saved search has no advanced query."),
            detail: $gettext("Open it in Simple Search to see its filters."),
        });
        return;
    }
    searchAppliedQuery();
}

function onExportResults(exportRequest: ExportRequest): void {
    if (!searchedGraphSlug.value) {
        return;
    }
    void exportResults({
        queries: advancedQuery.value ? [advancedQuery.value] : [],
        graphSlugs: [searchedGraphSlug.value],
        exportRequest,
    });
}
</script>

<template>
    <div class="advanced-search">
        <Skeleton
            v-if="isLoading"
            class="advanced-search-loading"
        />

        <Message
            v-else-if="loadError"
            severity="error"
        >
            {{ loadError.message }}
        </Message>

        <ResourceTypeChooser
            v-else-if="!root"
            :resource-types="searchableGraphs"
            @select-resource-type="onSelectResourceType"
            @run-saved-search="
                onRunSavedQuery($event.queryDefinition, $event.searchName)
            "
        />

        <Splitter
            v-else
            class="advanced-search-splitter"
            @resizestart="onSplitterResizeStart"
            @resize="onSplitterResize"
            @resizeend="onSplitterResizeEnd"
        >
            <SplitterPanel
                class="advanced-search-main"
                :size="resultsPanelSize"
                :min-size="RESULTS_PANEL_MIN_SIZE"
            >
                <QueryBuilder
                    :is-searching="isSearching"
                    @search="onSearch"
                    @describe="isDescribeVisible = true"
                    @clear-all="onClearAll"
                    @change-model="searchNewModel"
                />
                <ResultsToolbar
                    :total-results="resultCount"
                    :sort-field="sortField"
                    :sort-direction="sortDirection"
                    :show-saved-searches="isSavedSearchesOpen"
                    :show-export-results="isExportResultsOpen"
                    :hide-filters-button="true"
                    :hide-time-button="true"
                    :hide-map-button="true"
                    :hide-include-related="true"
                    @update:sort-field="onSortFieldUpdate"
                    @update:sort-direction="onSortDirectionUpdate"
                    @toggle-saved-searches="onToggleSavedSearches"
                    @toggle-export-results="onToggleExportResults"
                >
                    <template #view-switch>
                        <div
                            v-if="searchedModelHasLocations"
                            class="results-view-switch"
                            role="group"
                            :aria-label="$gettext('Show results as')"
                        >
                            <Button
                                class="results-view-option"
                                icon="pi pi-list"
                                size="small"
                                :label="$gettext('List')"
                                :aria-pressed="
                                    resultsView === RESULTS_VIEW_LIST
                                "
                                @click="showResultsList"
                            />
                            <Button
                                class="results-view-option"
                                icon="pi pi-map"
                                size="small"
                                :label="$gettext('Map')"
                                :aria-pressed="resultsView === RESULTS_VIEW_MAP"
                                :disabled="!canShowResultsMap"
                                @click="showResultsMap"
                            />
                        </div>
                    </template>
                </ResultsToolbar>
                <Message
                    v-if="searchError"
                    severity="error"
                    class="advanced-search-error"
                >
                    {{ searchError.message }}
                </Message>
                <template v-else-if="searchResults">
                    <SearchResults
                        v-show="resultsView === RESULTS_VIEW_LIST"
                        :key="searchResultsInstanceKey"
                        :results="searchResults"
                        :is-searching="isSearching"
                        :graph-models="graphs"
                        @request-page="onRequestPage"
                    />
                    <ResultsMap
                        v-if="hasOpenedResultsMap"
                        v-show="resultsView === RESULTS_VIEW_MAP"
                        :tile-url="resultsMapTileUrl"
                        :location-summary="resultsLocationSummary"
                        :total-count="resultCount"
                        :is-stale="hasUnsearchedChanges"
                        :has-failed="hasResultsMapFailed"
                        @search="onSearch"
                    />
                </template>
                <span
                    v-else
                    class="advanced-search-empty"
                >
                    {{ $gettext("Add conditions and click Search.") }}
                </span>
            </SplitterPanel>

            <SplitterPanel
                class="advanced-search-side-panel"
                :size="visibleSidePanelSize"
                :min-size="sidePanelMinSize"
                :style="sidePanelStyle"
            >
                <div
                    class="advanced-search-side-panel-content"
                    :class="sidePanelContentClass"
                >
                    <OperandPanel v-if="isOperandPanelOpen" />
                    <RelationshipGraph
                        v-else-if="isRelatedResourcesOpen"
                        :resources="relatedResources"
                        @remove-resource="removeRelatedResource"
                        @graph-visibility-change="
                            setRelatedResourcesGraphVisible
                        "
                        @close="closeSidePanel()"
                    />
                    <SavedSearchPanel
                        v-else-if="isSavedSearchesOpen"
                        :definition-to-save="definitionToSave"
                        :only-advanced-queries="true"
                        @run-query="onRunSavedQuery"
                        @close="closeSidePanel()"
                    />
                    <ExportResultsPanel
                        v-else-if="isExportResultsOpen"
                        :export-state="exportState"
                        :result-count="resultCount"
                        @export="onExportResults"
                        @close="closeSidePanel()"
                    />
                    <AdvancedSearchHelp
                        v-else-if="isHelpRequested"
                        :can-go-back="true"
                        @back="isHelpRequested = false"
                    />
                    <ModelRelationshipsPanel
                        v-else
                        :graph-slug="root.graphSlug"
                        @open-help="isHelpRequested = true"
                    />
                </div>
                <ResultPanelOverlay :host="resultPanelHost" />
            </SplitterPanel>
        </Splitter>

        <PayloadAnalyzer
            v-if="prunedPayload"
            v-model:visible="isDescribeVisible"
            :datatypes-to-advanced-search-facets="
                datatypesToAdvancedSearchFacets
            "
            :graphs="graphs"
            :payload="prunedPayload"
        />

        <Toast />
    </div>
</template>

<style>
/* Dropdown overlays are teleported to <body>, outside the scoped root, so
   target them globally — but only while Advanced Search is mounted. Option
   rows inherit from the overlay; the filter input has a fixed theme size. */
body:has(.advanced-search)
    :is(
        .p-select-overlay,
        .p-treeselect-overlay,
        .p-multiselect-overlay,
        .p-cascadeselect-overlay
    ),
body:has(.advanced-search)
    :is(
        .p-select-overlay,
        .p-treeselect-overlay,
        .p-multiselect-overlay,
        .p-cascadeselect-overlay
    )
    .p-inputtext {
    border-radius: 0.2rem;
    font-size: 1.2rem;
}

/* Toasts are teleported too, and the theme sizes their summary and detail
   on their own */
body:has(.advanced-search) :is(.p-toast-summary, .p-toast-detail) {
    font-size: 1.2rem;
}
</style>

<style scoped>
.advanced-search {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    overflow: hidden;
    background: var(--p-content-background);
    color: var(--p-text-color);
    font-size: var(--p-arches-search-font-size);
}

/* Normalize every dropdown and text input to the same font size (and
   therefore height). The theme hard-codes .p-select-label and .p-inputtext
   to 1rem, while the other dropdown labels inherit, so set them all
   explicitly. .p-inputtext also covers InputNumber and DatePicker inputs. */
.advanced-search
    :deep(
        :is(
                .p-select-label,
                .p-treeselect-label,
                .p-multiselect-label,
                .p-cascadeselect-label,
                .p-inputtext,
                .p-textarea
            )
    ) {
    font-size: 1.2rem;
}

.advanced-search
    :deep(
        :is(
                .p-select,
                .p-treeselect,
                .p-multiselect,
                .p-cascadeselect,
                .p-inputtext,
                .p-textarea
            )
    ) {
    border-radius: 0.2rem;
}

.advanced-search .advanced-search-loading {
    block-size: 100%;
}

.advanced-search .advanced-search-splitter {
    flex: 1;
    min-block-size: 0;
    overflow: hidden;
    border-radius: 0;
}

.advanced-search .advanced-search-main {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    overflow: hidden;
}

/* List and Map read as one control, the pressed one filled */
.advanced-search .results-view-switch {
    display: inline-flex;
    margin-inline-start: 0.8rem;
}

.advanced-search .results-view-switch .results-view-option.p-button {
    gap: 0.4rem;
    padding-block: 0.4rem;
    padding-inline: 1rem;
    border: 0.1rem solid var(--arches-search-icon-btn-border);
    border-radius: 0;
    background: var(--arches-search-card-bg);
    color: var(--arches-search-sec-btn-text);
    font-size: 1.2rem;
}

.advanced-search
    .results-view-switch
    .results-view-option.p-button:first-child {
    border-start-start-radius: 0.4rem;
    border-end-start-radius: 0.4rem;
}

.advanced-search .results-view-switch .results-view-option.p-button:last-child {
    border-inline-start: 0;
    border-start-end-radius: 0.4rem;
    border-end-end-radius: 0.4rem;
}

.advanced-search
    .results-view-switch
    .results-view-option.p-button:not(:disabled):hover {
    background: var(--arches-search-sec-btn-hover-bg);
    color: var(--p-text-color);
}

.advanced-search
    .results-view-switch
    .results-view-option.p-button[aria-pressed="true"] {
    background: var(--arches-search-primary-muted-bg);
    color: var(--p-primary-color);
    font-weight: 700;
}

/* Arches core forces a #005ecc ring on every button with !important, which
   is under 3:1 on the dark theme, so this one needs !important too */
.advanced-search
    .results-view-switch
    .results-view-option.p-button:focus-visible {
    outline: 0.2rem solid var(--p-primary-color) !important;
    outline-offset: 0.2rem !important;
}

.advanced-search .advanced-search-error {
    margin: 1.6rem;
}

.advanced-search .advanced-search-empty {
    padding: 2.4rem;
    color: var(--p-text-muted-color);
    font-size: 1.3rem;
}

/* Positioned for the result panel overlay that slides in over it */
.advanced-search .advanced-search-side-panel {
    position: relative;
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

.advanced-search .advanced-search-side-panel-content {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-inline-size: 20rem;
    overflow-y: auto;
    background-color: var(--arches-search-card-bg);
    opacity: 0;
    translate: 1.25rem 0;
    transition:
        opacity 180ms ease,
        translate 240ms ease;
}

.advanced-search .advanced-search-side-panel-content.side-panel-content-open {
    opacity: 1;
    translate: 0 0;
    border-inline-start: 0.1rem solid var(--p-content-border-color);
}

.advanced-search .advanced-search-splitter :deep(.p-splitter-gutter) {
    background: var(--p-content-border-color);
}
</style>
