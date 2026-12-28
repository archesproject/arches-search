<script setup lang="ts">
import { ref, useTemplateRef, watch } from "vue";

import { useGettext } from "vue3-gettext";

import MapComponent from "@/arches_vue_components/components/MapComponent/MapComponent.vue";
import MapToolsPanel from "@/arches_vue_components/components/MapComponent/components/MapToolsPanel/MapToolsPanel.vue";
import SidePanelHeader from "@/arches_search/SimpleSearch/components/SidePanelHeader.vue";

import { resolveDefaultOverlayLayers } from "@/arches_vue_components/components/MapComponent/composables/useMapContext.ts";
import { useDefaultMapInteractionTools } from "@/arches_vue_components/components/MapComponent/composables/useDefaultMapInteractionTools.ts";
import { useResultsMapFocus } from "@/arches_search/SimpleSearch/composables/useResultsMapFocus.ts";
import { useResultsMapHover } from "@/arches_search/SimpleSearch/composables/useResultsMapHover.ts";
import { useSearchFilters } from "@/arches_search/SimpleSearch/composables/useSearchFilters.ts";
import { SEARCH_RESULTS_SOURCE } from "@/arches_search/SimpleSearch/types.ts";

import type { FeatureCollection } from "geojson";
import type { VectorTileSource } from "maplibre-gl";

import type {
    MapLayer,
    MapSource,
} from "@/arches_vue_components/components/MapComponent/types.ts";

const UPDATE_MODEL_VALUE_EVENT = "update:modelValue" as const;
const REMOVE_EVENT = "remove" as const;
const CLOSE_EVENT = "close" as const;
const SEARCH_RESULTS_FEATURE_ID_PROPERTY = "resourceinstanceid";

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

const { resultsTileUrl } = useSearchFilters();
const { $gettext } = useGettext();

const mapToolsTool = useDefaultMapInteractionTools().find(
    (tool) => tool.component === MapToolsPanel,
);

const mapComponentRef =
    useTemplateRef<InstanceType<typeof MapComponent>>("mapComponent");
const isMapReady = ref(false);

const { addResultsHoverLayers, listenForResultsHover } =
    useResultsMapHover(mapComponentRef);
useResultsMapFocus(mapComponentRef, isMapReady);

watch(resultsTileUrl, setSearchTiles);

watch(
    () => isVisible,
    (visible) => {
        if (visible) {
            applyMapToolsState();
        }
    },
);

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
    listenForResultsHover();
    isMapReady.value = true;
    if (isVisible) {
        applyMapToolsState();
    }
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

function onOverlaysUpdated(): void {
    addResultsHoverLayers();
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

function resolveSearchOverlayLayers(
    candidateOverlayLayers: MapLayer[],
): MapLayer[] {
    const searchOnlyOverlays = candidateOverlayLayers.filter(
        (layer) =>
            layer.isoverlay && layer.activated !== false && layer.searchonly,
    );
    const hiddenDefaultOverlays = resolveDefaultOverlayLayers(
        candidateOverlayLayers,
    ).map((layer) => ({ ...layer, addtomap: false }));
    return [...searchOnlyOverlays, ...hiddenDefaultOverlays];
}

function resolveSearchMapSources(
    candidateMapSources: MapSource[],
): MapSource[] {
    return candidateMapSources.map((mapSource) => {
        if (mapSource.name !== SEARCH_RESULTS_SOURCE) {
            return mapSource;
        }
        return {
            ...mapSource,
            source: {
                ...mapSource.source,
                promoteId: SEARCH_RESULTS_FEATURE_ID_PROPERTY,
            },
        };
    });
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
        <MapComponent
            ref="mapComponent"
            :value="modelValue"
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
