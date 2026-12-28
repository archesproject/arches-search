<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import ProgressBar from "openvue/progressbar";

import { useDelayedFlag } from "@/arches_search/composables/useDelayedFlag.ts";
import { SEARCH_RESULTS_SOURCE } from "@/arches_search/SimpleSearch/types.ts";

import type {
    Map as MapLibreMap,
    MapSourceDataEvent,
    MapStyleDataEvent,
} from "maplibre-gl";

type MapDataEvent = MapSourceDataEvent | MapStyleDataEvent;

const DATA_LOADING_EVENT = "dataloading";
const SOURCE_DATA_EVENT = "sourcedata";
const IDLE_EVENT = "idle";

const {
    map,
    isSearching = false,
    sourceId = SEARCH_RESULTS_SOURCE,
} = defineProps<{
    // The map whose result tiles are watched, once it is ready
    map: MapLibreMap | null | undefined;
    // A search for new results is running, before any tiles are asked for
    isSearching?: boolean;
    sourceId?: string;
}>();

const { $gettext } = useGettext();

const isLoadingTiles = ref(false);

const isShown = useDelayedFlag(() => isSearching || isLoadingTiles.value);

watch(
    () => map,
    function followMap(
        currentMap: MapLibreMap | null | undefined,
        previousMap: MapLibreMap | null | undefined,
    ): void {
        stopListening(previousMap);
        isLoadingTiles.value = false;
        if (!currentMap) {
            return;
        }
        currentMap.on(DATA_LOADING_EVENT, onDataLoading);
        currentMap.on(SOURCE_DATA_EVENT, onSourceData);
        currentMap.on(IDLE_EVENT, onIdle);
    },
    { immediate: true },
);

onBeforeUnmount(() => {
    stopListening(map);
});

function stopListening(oldMap: MapLibreMap | null | undefined): void {
    oldMap?.off(DATA_LOADING_EVENT, onDataLoading);
    oldMap?.off(SOURCE_DATA_EVENT, onSourceData);
    oldMap?.off(IDLE_EVENT, onIdle);
}

function isResultsSourceEvent(event: MapDataEvent): boolean {
    return event.dataType === "source" && event.sourceId === sourceId;
}

function onDataLoading(event: MapDataEvent): void {
    if (isResultsSourceEvent(event)) {
        isLoadingTiles.value = true;
    }
}

function onSourceData(event: MapDataEvent): void {
    if (
        isResultsSourceEvent(event) &&
        map?.getSource(sourceId) &&
        map.isSourceLoaded(sourceId)
    ) {
        isLoadingTiles.value = false;
    }
}

function onIdle(): void {
    isLoadingTiles.value = false;
}
</script>

<template>
    <!-- A zero-height anchor, so the bar overlays the map's top edge -->
    <div class="map-loading-bar">
        <ProgressBar
            v-if="isShown"
            class="map-loading-bar-progress"
            mode="indeterminate"
            :aria-label="$gettext('Loading results on the map')"
        />
    </div>
</template>

<style scoped>
.map-loading-bar {
    position: relative;
    z-index: 3;
    block-size: 0;
    inline-size: 100%;
}

.map-loading-bar .map-loading-bar-progress {
    position: absolute;
    inset-block-start: 0;
    inset-inline: 0;
    block-size: 0.3rem;
    border-radius: 0;
    pointer-events: none;
}
</style>
