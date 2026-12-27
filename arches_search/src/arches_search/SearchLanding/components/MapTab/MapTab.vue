<script setup lang="ts">
import { ref, useTemplateRef } from "vue";
import { useRouter } from "vue-router";

import MapComponent from "@/arches_vue_components/components/MapComponent/MapComponent.vue";
import SpatialFilterPanel from "@/arches_search/SearchLanding/components/MapTab/components/SpatialFilterPanel/SpatialFilterPanel.vue";
import SearchFeaturePopup from "@/arches_search/SimpleSearch/components/SearchFeaturePopup.vue";

import { routeNames } from "@/arches_search/routes.ts";
import { loadAllResourcesTileUrl } from "@/arches_search/SearchLanding/components/MapTab/all-resources-tiles.ts";
import {
    provideSearchHere,
    toAreaFilterFeatures,
} from "@/arches_search/SimpleSearch/composables/useSearchHere.ts";
import { usePendingSearchStore } from "@/arches_search/stores/usePendingSearchStore.ts";
import {
    resolveSearchMapSources,
    resolveSearchOverlayLayers,
} from "@/arches_search/utils/results-map-layers.ts";
import { SEARCH_RESULTS_SOURCE } from "@/arches_search/SimpleSearch/types.ts";

import type { FeatureCollection, Geometry } from "geojson";
import type { VectorTileSource } from "maplibre-gl";
import type { MapSettings } from "@/arches_vue_components/components/MapComponent/types.ts";

const LANDING_MAP_SETTINGS: Partial<MapSettings> = {
    showFullscreenControl: false,
    showCursorCoordinates: false,
    showMapScale: false,
    showZoomLevel: false,
};

const router = useRouter();
// "Search here" in a popup adds the clicked geometry to the area to search
provideSearchHere(addToSearchArea);

const mapComponentRef =
    useTemplateRef<InstanceType<typeof MapComponent>>("mapComponent");
const mapFilter = ref<FeatureCollection | null>(null);
// Every resource drawn as a search result, the way the results maps draw
// them, rather than in each model's own style
let allResourcesTileUrl: Promise<string> | null = null;

function onMapReady(): void {
    void setResultsTiles();
}

// The results layer is added again whenever the overlays change
function onOverlaysUpdated(): void {
    void setResultsTiles();
}

async function setResultsTiles(): Promise<void> {
    const map = mapComponentRef.value?.map;
    if (!map) {
        return;
    }
    try {
        allResourcesTileUrl ??= loadAllResourcesTileUrl();
        const tileUrl = await allResourcesTileUrl;
        map
            .getSource<VectorTileSource>(SEARCH_RESULTS_SOURCE)
            ?.setTiles([tileUrl]);
    } catch (error) {
        // Asked for again the next time the overlays change
        allResourcesTileUrl = null;
        console.error("Failed to load the map's resources:", error);
    }
}

function onMapUpdate(updatedValue: FeatureCollection): void {
    mapFilter.value = updatedValue.features.length > 0 ? updatedValue : null;
}

// The added geometry is selected, as a drawn one is, so the buffer inputs
// apply to it
function addToSearchArea(geometry: Geometry): void {
    const context = mapComponentRef.value?.context;
    if (!context) {
        return;
    }
    const existingIds = new Set(
        context.drawnFeatures.value.map((feature) => feature.id),
    );
    if (!context.addFeatures(toAreaFilterFeatures(geometry))) {
        return;
    }
    const addedFeature = context.drawnFeatures.value
        .filter((feature) => !existingIds.has(feature.id))
        .at(-1);
    if (addedFeature) {
        context.selectDrawnFeature(addedFeature);
    }
}

function onSearch(): void {
    if (!mapFilter.value) {
        return;
    }
    usePendingSearchStore().set({ mapFilter: mapFilter.value });
    router.push({ name: routeNames.simpleSearch });
}
</script>

<template>
    <div class="map-tab-map">
        <MapComponent
            ref="mapComponent"
            :interaction-tools="[]"
            :settings="LANDING_MAP_SETTINGS"
            :feature-popup-component="SearchFeaturePopup"
            :resolve-overlay-layers="resolveSearchOverlayLayers"
            :resolve-map-sources="resolveSearchMapSources"
            :open-popups-inside-drawn-shapes="true"
            @update:overlays="onOverlaysUpdated"
            @update:value="onMapUpdate"
            @ready="onMapReady"
        >
            <template #overlay="{ context }">
                <SpatialFilterPanel
                    class="map-tab-spatial-filter"
                    :context="context"
                    @search="onSearch"
                />
            </template>
        </MapComponent>
    </div>
</template>

<style scoped>
.map-tab-map {
    display: flex;
    flex-direction: column;
    flex-grow: 1;
    inline-size: 100%;
    min-block-size: 70rem;
}

/* Above the spatial filter panel, so the place search's results list opens
   over it. The control area itself takes no clicks, only its controls. */
.map-tab-map :deep(.maplibregl-ctrl-top-right) {
    z-index: 3;
    inset-block-start: 5rem;
}

/* The place search spans the spatial filter panel's width, directly above
   it, which leaves the zoom controls beside it at the same height */
.map-tab-map :deep(.maplibregl-ctrl-top-right .map-geocoder) {
    position: absolute;
    inset-block-start: 1rem;
    inset-inline-end: 5rem;
    inline-size: 35rem;
    min-inline-size: 0;
    max-inline-size: none;
    margin: 0;
}

.map-tab-spatial-filter {
    align-self: flex-end;
    inline-size: 35rem;
    max-inline-size: 100%;
    min-block-size: 0;
    /* Below the place search, which sits above the map's zoom controls */
    margin-block: 10.4rem 1.6rem;
    margin-inline-end: 5rem;
}
</style>
