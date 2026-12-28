<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import MapComponent from "@/arches_vue_components/components/MapComponent/MapComponent.vue";
import MapLoadingBar from "@/arches_search/components/MapLoadingBar/MapLoadingBar.vue";
import SidePanelHeader from "@/arches_search/SimpleSearch/components/SidePanelHeader.vue";

import { useLocationConditions } from "@/arches_search/AdvancedSearch/composables/useLocationConditions.ts";
import { useQueryBuilder } from "@/arches_search/AdvancedSearch/composables/useQueryBuilder.ts";
import { useResultsMapFocus } from "@/arches_search/SimpleSearch/composables/useResultsMapFocus.ts";
import { useResultsMapHover } from "@/arches_search/SimpleSearch/composables/useResultsMapHover.ts";
import { useResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";
import { offerSearchMapExpand } from "@/arches_search/SimpleSearch/composables/useSearchMapExpandTarget.ts";
import {
    resolveSearchMapSources,
    resolveSearchOverlayLayers,
} from "@/arches_search/utils/results-map-layers.ts";
import { SEARCH_RESULTS_SOURCE } from "@/arches_search/SimpleSearch/types.ts";

import type { FeatureCollection } from "geojson";
import type { VectorTileSource } from "maplibre-gl";
import type { LocationSummary } from "@/arches_search/SimpleSearch/types.ts";

// Room around the results when the map fits to them, and how far in it may
// go for a single point
const FIT_PADDING_PIXELS = 48;
const FIT_MAX_ZOOM = 14;
const SEARCH_EVENT = "search" as const;
const CLOSE_EVENT = "close" as const;

const {
    tileUrl,
    locationSummary,
    totalCount,
    isStale,
    hasFailed,
    isSearching = false,
} = defineProps<{
    tileUrl: string | null;
    locationSummary: LocationSummary | null;
    totalCount: number;
    // The query has changed since these results were searched
    isStale: boolean;
    hasFailed: boolean;
    // A search for new results is running
    isSearching?: boolean;
}>();

const emit = defineEmits<{
    (event: typeof SEARCH_EVENT): void;
    (event: typeof CLOSE_EVENT): void;
}>();

const { $gettext, $ngettext } = useGettext();
const queryBuilder = useQueryBuilder();
const { conditions, areas } = useLocationConditions();
const resultsMapSelection = useResultsMapSelection();
offerSearchMapExpand();

const mapComponentRef =
    useTemplateRef<InstanceType<typeof MapComponent>>("mapComponent");
const isMapReady = ref(false);

const { addResultsHoverLayers, listenForResultsHover } =
    useResultsMapHover(mapComponentRef);
useResultsMapFocus(
    mapComponentRef,
    isMapReady,
    computed(() => tileUrl),
);

const countText = computed<string>(() => {
    if (!locationSummary) {
        return $gettext("Map of results");
    }
    return $ngettext(
        "Showing %{located} of %{total} result on the map",
        "Showing %{located} of %{total} results on the map",
        totalCount,
        {
            located: String(locationSummary.located_count),
            total: String(totalCount),
        },
    );
});

// Drawn read-only, so the query's areas show without inviting edits here
const conditionAreas = computed<FeatureCollection | null>(() =>
    areas.value.features.length > 0 ? areas.value : null,
);

const hasNoLocatedResults = computed<boolean>(
    () => locationSummary?.located_count === 0,
);

watch(() => tileUrl, setSearchTiles);
// With the selection cleared, as on going back to the list, the map shows
// nothing as selected when it is opened again
watch(
    () => resultsMapSelection?.selectedResourceId.value ?? null,
    (selectedResourceId) => {
        if (selectedResourceId === null) {
            mapComponentRef.value?.context.closeFeaturePopup();
            mapComponentRef.value?.context.clearFeatureHighlight();
        }
    },
);
watch(() => [locationSummary?.bounds, isMapReady.value] as const, fitToResults);

function onMapReady(): void {
    listenForResultsHover();
    isMapReady.value = true;
}

function onOverlaysUpdated(): void {
    addResultsHoverLayers();
    void setSearchTiles();
}

async function setSearchTiles(): Promise<void> {
    const map = mapComponentRef.value?.map;
    if (!map || !tileUrl) {
        return;
    }
    if (!map.areTilesLoaded()) {
        await map.once("idle");
    }
    map.getSource<VectorTileSource>(SEARCH_RESULTS_SOURCE)?.setTiles([tileUrl]);
}

function fitToResults(): void {
    const bounds = locationSummary?.bounds;
    const map = mapComponentRef.value?.map;
    if (!bounds || !map || !isMapReady.value) {
        return;
    }
    const [west, south, east, north] = bounds;
    map.fitBounds(
        [
            [west, south],
            [east, north],
        ],
        { padding: FIT_PADDING_PIXELS, maxZoom: FIT_MAX_ZOOM, animate: false },
    );
}

function scrollToQueryItem(itemId: string): void {
    void nextTick(() => {
        const item = document.querySelector<HTMLElement>(
            `[data-query-item-id="${itemId}"]`,
        );
        item?.scrollIntoView({ block: "nearest" });
        item
            ?.querySelector<HTMLElement>("button, input, [tabindex='0']")
            ?.focus();
    });
}

// Opens the condition's own editor, where its area is drawn and changed
function editCondition(rowId: string): void {
    queryBuilder.openRowPanel(rowId);
    scrollToQueryItem(rowId);
}

// A new row starts empty: the user picks which model's location field it
// reads, which is the choice the map cannot make for them
function addCondition(): void {
    const root = queryBuilder.root.value;
    if (!root) {
        return;
    }
    scrollToQueryItem(queryBuilder.addRow(root.id));
}
</script>

<template>
    <section
        class="results-map"
        :aria-label="$gettext('Map of results')"
    >
        <SidePanelHeader
            icon="pi pi-map"
            :title="$gettext('Results Map')"
            @close="emit(CLOSE_EVENT)"
        />
        <div
            class="results-map-note"
            role="note"
        >
            <div class="results-map-note-body">
                <div
                    v-if="isStale"
                    class="results-map-stale"
                >
                    <span>{{
                        $gettext("The query has changed since this search.")
                    }}</span>
                    <Button
                        class="results-map-search-again"
                        icon="pi pi-search"
                        size="small"
                        :label="$gettext('Search again')"
                        @click="emit(SEARCH_EVENT)"
                    />
                </div>
                <div class="results-map-summary">
                    <p class="results-map-count">{{ countText }}</p>
                    <p class="results-map-explanation">
                        {{
                            $gettext(
                                "This map shows where the results are. To change where the search looks, edit a location condition in the query.",
                            )
                        }}
                    </p>
                </div>
                <div
                    v-if="conditions.length > 0"
                    class="results-map-conditions"
                >
                    <p class="results-map-filters-title">
                        <span>{{ $gettext("Filters") }}</span>
                        <span
                            aria-hidden="true"
                            class="results-map-area-swatch"
                        />
                    </p>
                    <ul class="results-map-condition-list">
                        <li
                            v-for="condition in conditions"
                            :key="condition.rowId"
                            class="results-map-condition"
                        >
                            <span class="results-map-condition-label">{{
                                condition.label
                            }}</span>
                            <Button
                                class="results-map-edit"
                                icon="pi pi-pencil"
                                size="small"
                                variant="link"
                                :label="$gettext('Edit')"
                                :aria-label="
                                    $gettext(
                                        'Edit location condition: %{condition}',
                                        { condition: condition.label },
                                        true,
                                    )
                                "
                                @click="editCondition(condition.rowId)"
                            />
                        </li>
                    </ul>
                </div>
                <Button
                    v-else
                    class="results-map-add"
                    icon="pi pi-plus"
                    size="small"
                    variant="outlined"
                    :label="$gettext('Add location condition')"
                    @click="addCondition"
                />
            </div>
        </div>

        <div class="results-map-stage">
            <MapLoadingBar
                :map="mapComponentRef?.map"
                :is-searching="isSearching"
            />
            <MapComponent
                ref="mapComponent"
                :value="conditionAreas"
                :is-read-only="true"
                :resolve-overlay-layers="resolveSearchOverlayLayers"
                :resolve-map-sources="resolveSearchMapSources"
                @update:overlays="onOverlaysUpdated"
                @ready="onMapReady"
            />
            <p
                v-if="hasFailed"
                class="results-map-overlay-message"
                role="status"
            >
                {{ $gettext("The results could not be drawn on the map.") }}
            </p>
            <p
                v-else-if="hasNoLocatedResults"
                class="results-map-overlay-message"
                role="status"
            >
                {{ $gettext("None of these results has a location to show.") }}
            </p>
        </div>
    </section>
</template>

<style scoped>
.results-map {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 0;
}

/* Above the map, scrolling on its own when the query has many location
   conditions, so the map keeps most of the panel */
.results-map .results-map-note {
    display: flex;
    flex-shrink: 0;
    gap: 1rem;
    max-block-size: 40%;
    padding-block: 1rem;
    padding-inline: 1.6rem;
    overflow-y: auto;
    border-block-end: 0.1rem solid var(--p-content-border-color);
    background: var(--arches-search-primary-muted-bg);
    color: var(--p-text-color);
    font-size: 1.3rem;
    line-height: 1.5;
}

/* The summary and the location conditions share the width equally, under
   the out-of-date warning when there is one */
.results-map .results-map-note-body {
    display: flex;
    flex: 1;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 0.8rem 2.4rem;
    min-inline-size: 0;
}

/* The count is the explanation's title */
.results-map .results-map-summary {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    gap: 0.2rem;
    min-inline-size: 0;
}

.results-map .results-map-note-body p {
    margin: 0;
}

.results-map .results-map-count,
.results-map .results-map-filters-title {
    font-weight: 700;
}

/* The swatch beside it echoes how the map shades the filters' areas */
.results-map .results-map-note-body .results-map-filters-title {
    display: flex;
    align-items: center;
    gap: 0.6rem;
}

/* Styled as Advanced Search's other warnings, so an out-of-date map is
   hard to miss */
.results-map .results-map-note-body .results-map-stale {
    display: flex;
    flex-basis: 100%;
    flex-direction: row;
    align-items: center;
    gap: 0.8rem;
    padding: 1rem;
    border: 0.1rem solid var(--arches-search-warn-border);
    border-radius: 0.2rem;
    background: var(--arches-search-warn-bg);
    color: var(--arches-search-warn-message-text);
    font-weight: 600;
    text-align: center;
}

/* In the warning's own colors, so it reads as part of it */
.results-map .results-map-stale .results-map-search-again.p-button {
    gap: 0.4rem;
    padding-block: 0.4rem;
    padding-inline: 1.2rem;
    border: 0.1rem solid var(--arches-search-warn-message-text);
    border-radius: 0.2rem;
    background: var(--arches-search-warn-message-text);
    color: var(--arches-search-warn-bg);
    font-size: 1.3rem;
    font-weight: 600;
}

.results-map
    .results-map-stale
    .results-map-search-again.p-button:not(:disabled):hover {
    border: 0.1rem solid var(--arches-search-warn-border);
    background: var(--arches-search-warn-border);
    color: var(--arches-search-warn-bg);
}

/* Arches core forces a #005ecc ring on every button with !important */
.results-map
    .results-map-stale
    .results-map-search-again.p-button:focus-visible {
    outline: 0.2rem solid var(--arches-search-warn-message-text) !important;
    outline-offset: 0.2rem !important;
}

.results-map .results-map-conditions {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    gap: 0.2rem;
    min-inline-size: 0;
}

.results-map .results-map-condition-list {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.results-map .results-map-condition {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
}

/* Echoes how the map shades a condition's area */
.results-map .results-map-area-swatch {
    flex-shrink: 0;
    inline-size: 1.2rem;
    block-size: 1.2rem;
    border: 0.15rem solid var(--arches-search-map-query-area);
    border-radius: 0.2rem;
    background: color-mix(
        in srgb,
        var(--arches-search-map-query-area) 20%,
        transparent
    );
}

.results-map .results-map-condition-label {
    font-weight: 600;
}

.results-map .results-map-edit.p-button,
.results-map .results-map-add.p-button {
    gap: 0.4rem;
    font-size: 1.2rem;
}

.results-map .results-map-edit.p-button {
    padding: 0;
}

.results-map .results-map-add.p-button {
    align-self: flex-start;
    margin-block-start: 0.2rem;
    border-radius: 0.4rem;
}

.results-map .results-map-stage {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 24rem;
    min-inline-size: 0;
}

.results-map .results-map-overlay-message {
    position: absolute;
    inset-block-start: 1.2rem;
    inset-inline: 1.2rem;
    z-index: 2;
    inline-size: fit-content;
    margin-block: 0;
    margin-inline: auto;
    padding-block: 0.8rem;
    padding-inline: 1.4rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
    background: var(--p-content-background);
    color: var(--p-text-color);
    font-size: 1.3rem;
}
</style>
