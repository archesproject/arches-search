<script setup lang="ts">
import { ref, useTemplateRef, watch } from "vue";

import { useGettext } from "vue3-gettext";

import MapComponent from "@/arches_vue_components/components/MapComponent/MapComponent.vue";
import MapToolsPanel from "@/arches_vue_components/components/MapComponent/components/MapToolsPanel/MapToolsPanel.vue";
import MapLoadingBar from "@/arches_search/components/MapLoadingBar/MapLoadingBar.vue";
import SearchFeaturePopup from "@/arches_search/SimpleSearch/components/SearchFeaturePopup.vue";
import SidePanelHeader from "@/arches_search/SimpleSearch/components/SidePanelHeader.vue";

import { useDefaultMapInteractionTools } from "@/arches_vue_components/components/MapComponent/composables/useDefaultMapInteractionTools.ts";
import { useAdvancedQueryAreaLayers } from "@/arches_search/SimpleSearch/composables/useAdvancedQueryAreaLayers.ts";
import { useResultsMapFocus } from "@/arches_search/SimpleSearch/composables/useResultsMapFocus.ts";
import { useResultsMapHover } from "@/arches_search/SimpleSearch/composables/useResultsMapHover.ts";
import { useSearchFilters } from "@/arches_search/SimpleSearch/composables/useSearchFilters.ts";
import { offerSearchMapExpand } from "@/arches_search/SimpleSearch/composables/useSearchMapExpandTarget.ts";
import {
    resolveSearchMapSources,
    resolveSearchOverlayLayers,
} from "@/arches_search/utils/results-map-layers.ts";
import { SEARCH_RESULTS_SOURCE } from "@/arches_search/SimpleSearch/types.ts";

import type { FeatureCollection } from "geojson";
import type { VectorTileSource } from "maplibre-gl";

const UPDATE_MODEL_VALUE_EVENT = "update:modelValue" as const;
const REMOVE_EVENT = "remove" as const;
const CLOSE_EVENT = "close" as const;

const { modelValue, isVisible, openToolsOnShow } = defineProps<{
    modelValue: FeatureCollection | null;
    isVisible: boolean;
    openToolsOnShow: boolean;
}>();

const emit = defineEmits<{
    (event: typeof UPDATE_MODEL_VALUE_EVENT, value: FeatureCollection): void;
    (event: typeof REMOVE_EVENT): void;
    (event: typeof CLOSE_EVENT): void;
}>();
defineExpose({ openMapTools });

const { advancedQueryAreas, isLoadingNewResults, resultsTileUrl } =
    useSearchFilters();
const { $gettext } = useGettext();
offerSearchMapExpand();

// Here Map Tools is where the user draws an area to filter by, so it is
// labelled for that
const interactionTools = useDefaultMapInteractionTools().map((tool) =>
    tool.component === MapToolsPanel
        ? { ...tool, name: $gettext("Filters"), header: $gettext("Filters") }
        : tool,
);
const mapToolsTool = interactionTools.find(
    (tool) => tool.component === MapToolsPanel,
);

const mapComponentRef =
    useTemplateRef<InstanceType<typeof MapComponent>>("mapComponent");
const isMapReady = ref(false);
// The advanced search's areas have not been fitted to since they changed:
// the map can only fit once it is ready and shown
let isAreaFitPending = true;

const { addResultsHoverLayers, listenForResultsHover } =
    useResultsMapHover(mapComponentRef);
useResultsMapFocus(mapComponentRef, isMapReady);
const { showAdvancedQueryAreas } = useAdvancedQueryAreaLayers(
    mapComponentRef,
    advancedQueryAreas,
);

watch(resultsTileUrl, setSearchTiles);

watch(
    () => isVisible,
    (visible) => {
        if (visible) {
            applyMapToolsState();
            fitToAdvancedQueryAreasIfPending();
        }
    },
);

watch(advancedQueryAreas, () => {
    isAreaFitPending = true;
    fitToAdvancedQueryAreasIfPending();
});

watch(
    () => modelValue,
    (updatedModelValue) => {
        const context = mapComponentRef.value?.context;
        if (!isMapReady.value || !context) {
            return;
        }

        const updatedFeatures = updatedModelValue?.features ?? [];
        const updatedGeometries = JSON.stringify(
            updatedFeatures.map((feature) => feature.geometry),
        );
        const drawnGeometries = JSON.stringify(
            context.drawnFeatures.value.map((feature) => feature.geometry),
        );
        if (updatedGeometries === drawnGeometries) {
            return;
        }

        if (context.drawnFeatures.value.length > 0) {
            context.deleteAllDrawnFeatures();
        }
        if (updatedFeatures.length > 0) {
            context.addFeatures(updatedFeatures);
        }
    },
);

function onMapReady(): void {
    if (modelValue && modelValue.features.length > 0) {
        mapComponentRef.value?.context?.addFeatures(modelValue.features);
    }
    showAdvancedQueryAreas();
    listenForResultsHover();
    isMapReady.value = true;
    if (isVisible) {
        applyMapToolsState();
    }
    fitToAdvancedQueryAreasIfPending();
}

function openMapTools(): void {
    if (mapToolsTool) {
        mapComponentRef.value?.openPanel(mapToolsTool.name);
    }
}

// The panel stays mounted while hidden, so Map Tools is set each time it is
// shown rather than once when the map loads.
function applyMapToolsState(): void {
    const mapComponent = mapComponentRef.value;
    if (!isMapReady.value || !mapComponent || !mapToolsTool) {
        return;
    }
    if (openToolsOnShow) {
        openMapTools();
    } else if (mapComponent.activeToolName === mapToolsTool.name) {
        mapComponent.activeToolName = null;
    }
}

// Shapes the user drew are fitted to as they are added; with none, the
// advanced query's areas show where the search looks
function fitToAdvancedQueryAreasIfPending(): void {
    const mapComponent = mapComponentRef.value;
    if (
        !isAreaFitPending ||
        !isVisible ||
        !isMapReady.value ||
        !mapComponent?.map
    ) {
        return;
    }
    isAreaFitPending = false;
    const { context } = mapComponent;
    const areas = advancedQueryAreas.value;
    if (!areas || context.drawnFeatures.value.length > 0) {
        return;
    }
    context.fitToFeatures(areas.features);
}

function onOverlaysUpdated(): void {
    addResultsHoverLayers();
    showAdvancedQueryAreas();
    void setSearchTiles();
}

async function setSearchTiles(): Promise<void> {
    const map = mapComponentRef.value?.map;
    if (!map) {
        return;
    }
    if (!map.areTilesLoaded()) {
        await map.once("idle");
    }
    if (resultsTileUrl.value) {
        map
            .getSource<VectorTileSource>(SEARCH_RESULTS_SOURCE)
            ?.setTiles([resultsTileUrl.value]);
    }
}

function onMapUpdate(updatedValue: FeatureCollection): void {
    if (updatedValue.features.length === 0) {
        emit(REMOVE_EVENT);
    } else {
        emit(UPDATE_MODEL_VALUE_EVENT, updatedValue);
    }
}
</script>

<template>
    <div class="search-map-filter-panel">
        <SidePanelHeader
            icon="pi pi-map"
            :title="$gettext('Map Filter')"
            @close="emit(CLOSE_EVENT)"
        />
        <p
            v-if="advancedQueryAreas"
            class="advanced-query-areas-note"
        >
            <i
                class="pi pi-info-circle"
                aria-hidden="true"
            />
            <span>
                {{
                    $gettext(
                        "Dashed outlines are areas from the advanced search. Edit them in Advanced Search.",
                    )
                }}
            </span>
        </p>
        <MapLoadingBar
            :map="mapComponentRef?.map"
            :is-searching="isLoadingNewResults"
        />
        <MapComponent
            ref="mapComponent"
            :value="modelValue"
            :interaction-tools="interactionTools"
            :feature-popup-component="SearchFeaturePopup"
            :resolve-overlay-layers="resolveSearchOverlayLayers"
            :resolve-map-sources="resolveSearchMapSources"
            :open-popups-inside-drawn-shapes="true"
            @update:overlays="onOverlaysUpdated"
            @update:value="onMapUpdate"
            @ready="onMapReady"
        />
    </div>
</template>

<style scoped>
.search-map-filter-panel {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    background-color: var(--p-content-background);
    font-size: 1rem;
    line-height: 1.45;
}

.search-map-filter-panel .advanced-query-areas-note {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin: 0;
    padding-block: 0.8rem;
    padding-inline: 1.6rem;
    border-block-end: 0.1rem solid var(--p-content-border-color);
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

/* Map Tools buffer controls come from core's GeometryRow; restyle them for
   search only. The units dropdown renders its options inside itself
   (append-to="self"), so these reach the option list too. */
.search-map-filter-panel :deep(.geometry-buffer-distance .p-inputnumber-input),
.search-map-filter-panel :deep(.geometry-buffer-units) {
    border-radius: 0.2rem;
}

.search-map-filter-panel :deep(.geometry-buffer-units .p-select-option) {
    font-size: 1.2rem;
}
</style>
