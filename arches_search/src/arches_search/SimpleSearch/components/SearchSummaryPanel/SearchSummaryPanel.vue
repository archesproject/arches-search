<script setup lang="ts">
import { computed, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import ResultsLocationCard from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/components/ResultsLocationCard.vue";
import YourSearchCard from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/components/YourSearchCard.vue";

import {
    SAVED_SEARCH_CHANGE_AREA,
    buildSearchSummary,
    describeMapFilter,
    describeSavedSearchChanges,
    findSavedSearchChanges,
} from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/search-summary.ts";
import { useSearchFilters } from "@/arches_search/SimpleSearch/composables/useSearchFilters.ts";
import {
    sortDirectionForSpecs,
    sortFieldForSpecs,
} from "@/arches_search/SimpleSearch/utils/results-sort.ts";
import {
    ACTIVE_FILTER_KIND_MAP,
    ACTIVE_FILTER_KIND_RESOURCE_TYPE,
    LOCATION_SUMMARY_IDLE,
    LOCATION_SUMMARY_LOADING,
    LOCATION_SUMMARY_UNAVAILABLE,
    RESULTS_SORT_CREATED_TIME,
    RESULTS_SORT_NAME,
    RESULTS_SORT_NODE_PREFIX,
} from "@/arches_search/SimpleSearch/types.ts";

import type { GraphModel } from "@/arches_search/AdvancedSearch/types.ts";
import type {
    SearchSummary,
    SummaryFilter,
    SummaryTerm,
} from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/search-summary.ts";
import type { ActiveFilter } from "@/arches_search/SimpleSearch/types.ts";

const CLEAR_FILTERS_EVENT = "clear-filters" as const;
const SAVE_SEARCH_EVENT = "save-search" as const;
const OPEN_SEARCH_LIBRARY_EVENT = "open-search-library" as const;
const FILTER_BY_AREA_EVENT = "filter-by-area" as const;

const {
    activeFilters,
    graphModels,
    previousResultCount = null,
} = defineProps<{
    // Every chip the page shows, terms and types included
    activeFilters: ActiveFilter[];
    graphModels: GraphModel[];
    previousResultCount?: number | null;
}>();

const emit = defineEmits<{
    (event: typeof CLEAR_FILTERS_EVENT): void;
    (event: typeof SAVE_SEARCH_EVENT): void;
    (event: typeof OPEN_SEARCH_LIBRARY_EVENT): void;
    (event: typeof FILTER_BY_AREA_EVENT): void;
}>();

const { $gettext, $ngettext, current } = useGettext();
const {
    activeFilters: termFilters,
    activeGraphs,
    advancedQueryAreas,
    getSearchDefinition,
    isLoadingNewResults,
    includeRelated,
    loadResultsLocationSummary,
    mapFilter,
    nodeFilterConfigNodes,
    resultsLocationSummary,
    resultsLocationSummaryStatus,
    resultsTileUrl,
    savedSearchDefinition,
    savedSearchDescription,
    savedSearchName,
    searchResults,
    sort,
} = useSearchFilters();

const resultCount = computed<number>(
    () => searchResults.value.pagination.total_results,
);

// Idle only until the watcher below asks for it
const isLocationSummaryLoading = computed<boolean>(() =>
    [LOCATION_SUMMARY_IDLE, LOCATION_SUMMARY_LOADING].includes(
        resultsLocationSummaryStatus.value,
    ),
);

const savedSearchChanges = computed(() =>
    findSavedSearchChanges(savedSearchDefinition.value, getSearchDefinition()),
);

const terms = computed<SummaryTerm[]>(() =>
    termFilters.value.map((termFilter) => ({
        text: termFilter.text,
        kind: termFilter.kind,
    })),
);

const termFilterIds = computed<Set<string>>(
    () => new Set(termFilters.value.map((termFilter) => termFilter.id)),
);

// The chips past terms and types, in the order they show
const otherFilters = computed<ActiveFilter[]>(() =>
    activeFilters.filter(
        (activeFilter) =>
            activeFilter.kind !== ACTIVE_FILTER_KIND_RESOURCE_TYPE &&
            !termFilterIds.value.has(activeFilter.id),
    ),
);

const summaryFilters = computed<SummaryFilter[]>(() =>
    otherFilters.value.map((activeFilter) => {
        const isArea = activeFilter.kind === ACTIVE_FILTER_KIND_MAP;
        return {
            id: activeFilter.id,
            label: activeFilter.category,
            value: isArea
                ? describeMapFilter(mapFilter.value, $gettext, $ngettext) ??
                  activeFilter.text
                : activeFilter.text,
            isChanged:
                isArea &&
                savedSearchChanges.value.has(SAVED_SEARCH_CHANGE_AREA),
            note: activeFilter.inactiveNote,
        };
    }),
);

const typeLabels = computed<string[]>(() =>
    activeGraphs.value.map(
        (graph) =>
            graphModels.find((graphModel) => graphModel.graphid === graph.id)
                ?.name ?? graph.label,
    ),
);

const typeDescription = computed<string | null>(() => {
    if (activeGraphs.value.length !== 1) {
        return null;
    }
    const [graph] = activeGraphs.value;
    return (
        graphModels.find((graphModel) => graphModel.graphid === graph.id)
            ?.description || null
    );
});

// Named as the sort controls name it; null for the default order
const sortLabel = computed<string | null>(() => {
    if (sort.value.length === 0) {
        return null;
    }
    const field = sortFieldForSpecs(sort.value);
    let fieldLabel = $gettext("Relevance");
    if (field === RESULTS_SORT_NAME) {
        fieldLabel = $gettext("Title");
    } else if (field === RESULTS_SORT_CREATED_TIME) {
        fieldLabel = $gettext("Date created");
    } else if (field.startsWith(RESULTS_SORT_NODE_PREFIX)) {
        const nodeAlias = field.slice(RESULTS_SORT_NODE_PREFIX.length);
        fieldLabel =
            nodeFilterConfigNodes.value.find(
                (node) => node.node_alias === nodeAlias,
            )?.label ?? nodeAlias;
    }
    if (sortDirectionForSpecs(sort.value) === "desc") {
        return $gettext("%{field}, descending", { field: fieldLabel });
    }
    return $gettext("%{field}, ascending", { field: fieldLabel });
});

const summary = computed<SearchSummary>(() =>
    buildSearchSummary(
        {
            terms: terms.value,
            typeLabels: typeLabels.value,
            filters: summaryFilters.value,
            isAreaOnly:
                otherFilters.value.length > 0 &&
                otherFilters.value.every(
                    (activeFilter) =>
                        activeFilter.kind === ACTIVE_FILTER_KIND_MAP,
                ),
            savedSearchName: savedSearchName.value,
            savedSearchDescription: savedSearchDescription.value,
            changes: savedSearchChanges.value,
            includeRelated: includeRelated.value,
            sortLabel: sortLabel.value,
            typeDescription: typeDescription.value,
            locale: current,
        },
        $gettext,
        $ngettext,
    ),
);

const changesNote = computed<string | null>(() =>
    describeSavedSearchChanges(savedSearchChanges.value, current, $gettext),
);

// Choosing a type sets no filter, so a search of types alone has none to clear
const canClearFilters = computed<boolean>(
    () => terms.value.length > 0 || otherFilters.value.length > 0,
);

// Asked for only while this panel is on screen, once per set of results:
// searches made while another side panel is open never pay for it
watchEffect(() => {
    void loadResultsLocationSummary();
});
</script>

<template>
    <aside
        class="search-summary-panel"
        :aria-label="$gettext('About these results')"
    >
        <YourSearchCard
            :kind="summary.kind"
            :title="summary.title"
            :description="summary.description"
            :is-description-placeholder="summary.isDescriptionPlaceholder"
            :result-count="resultCount"
            :previous-result-count="previousResultCount"
            :changes-note="changesNote"
            :rows="summary.rows"
            :can-clear-filters="canClearFilters"
            @clear-filters="emit(CLEAR_FILTERS_EVENT)"
            @save-search="emit(SAVE_SEARCH_EVENT)"
            @open-search-library="emit(OPEN_SEARCH_LIBRARY_EVENT)"
        />
        <ResultsLocationCard
            v-if="resultCount > 0"
            :is-loading="isLocationSummaryLoading"
            :is-searching="isLoadingNewResults"
            :is-unavailable="
                resultsLocationSummaryStatus === LOCATION_SUMMARY_UNAVAILABLE
            "
            :located-count="resultsLocationSummary?.located_count ?? 0"
            :total-count="resultCount"
            :bounds="resultsLocationSummary?.bounds ?? null"
            :tile-url="resultsTileUrl"
            :map-filter="mapFilter"
            :advanced-query-areas="advancedQueryAreas"
            @filter-by-area="emit(FILTER_BY_AREA_EVENT)"
        />
    </aside>
</template>

<style scoped>
.search-summary-panel {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    padding: 1.6rem;
}
</style>
