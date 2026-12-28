<script setup lang="ts">
import {
    computed,
    onBeforeUnmount,
    ref,
    toRef,
    useTemplateRef,
    watch,
} from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import MapComponent from "@/arches_vue_components/components/MapComponent/MapComponent.vue";
import MapLoadingBar from "@/arches_search/components/MapLoadingBar/MapLoadingBar.vue";
import SearchFeaturePopup from "@/arches_search/SimpleSearch/components/SearchFeaturePopup.vue";

import { useAdvancedQueryAreaLayers } from "@/arches_search/SimpleSearch/composables/useAdvancedQueryAreaLayers.ts";
import {
    combineBounds,
    shouldPreviewMap,
} from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/search-summary.ts";
import {
    parseAttributions,
    readMapAttributions,
} from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/map-attribution.ts";
import {
    resolveSearchMapSources,
    resolveSearchOverlayLayers,
} from "@/arches_search/utils/results-map-layers.ts";
import { SEARCH_RESULTS_SOURCE } from "@/arches_search/SimpleSearch/types.ts";

import type { FeatureCollection } from "geojson";
import type { VectorTileSource } from "maplibre-gl";
import type { MapSettings } from "@/arches_vue_components/components/MapComponent/types.ts";
import type { AttributionPart } from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/map-attribution.ts";

const FILTER_BY_AREA_EVENT = "filter-by-area" as const;

// Room around the results when the preview fits to them, and how far in it
// may go for a single point
const FIT_PADDING_PIXELS = 32;
const FIT_MAX_ZOOM = 14;
const MAP_IDLE_EVENT = "idle";
// A picture of where the results are: nothing to read off it or work with
const PREVIEW_MAP_SETTINGS: Partial<MapSettings> = {
    showCursorCoordinates: false,
    showMapScale: false,
    showZoomLevel: false,
    geocoderVisible: false,
    showNavigationControl: false,
    showFullscreenControl: false,
    allow3d: false,
};

const {
    locatedCount = 0,
    totalCount,
    bounds = null,
    tileUrl = null,
    mapFilter = null,
    advancedQueryAreas = null,
    isLoading = false,
    isUnavailable = false,
    isSearching = false,
} = defineProps<{
    locatedCount?: number;
    totalCount: number;
    bounds?: [number, number, number, number] | null;
    tileUrl?: string | null;
    mapFilter?: FeatureCollection | null;
    // Areas of an advanced query's location conditions
    advancedQueryAreas?: FeatureCollection | null;
    // The counts are on their way, or the server could not work them out
    isLoading?: boolean;
    isUnavailable?: boolean;
    // A search for new results is waiting or running
    isSearching?: boolean;
}>();

// Filter opens the map ready to draw an area to filter by
const emit = defineEmits<{
    (event: typeof FILTER_BY_AREA_EVENT): void;
}>();

const { $gettext, $ngettext, current } = useGettext();

const mapComponentRef =
    useTemplateRef<InstanceType<typeof MapComponent>>("mapComponent");
const isMapReady = ref(false);
const { showAdvancedQueryAreas } = useAdvancedQueryAreaLayers(
    mapComponentRef,
    toRef(() => advancedQueryAreas),
);
// The basemap's credit, shown under the preview instead of over it
const attributionParts = ref<AttributionPart[]>([]);

const countFormatter = computed(() => new Intl.NumberFormat(current));

const hasMapFilter = computed<boolean>(
    () => (mapFilter?.features.length ?? 0) > 0,
);

const hasCounts = computed<boolean>(() => !isLoading && !isUnavailable);

const isPreviewShown = computed<boolean>(
    () => hasCounts.value && shouldPreviewMap(locatedCount, totalCount),
);

const locatedShare = computed<number>(() => {
    if (totalCount === 0) {
        return 0;
    }
    return Math.min(100, Math.round((100 * locatedCount) / totalCount));
});

const locatedText = computed<string>(() => {
    if (isLoading) {
        return $gettext("Finding where the results are…");
    }
    if (isUnavailable) {
        return $gettext("The results' locations could not be counted.");
    }
    if (locatedCount === 0) {
        return $gettext("None of these results has a location.");
    }
    if (totalCount === 1) {
        return $gettext("The result has a location.");
    }
    // The verb follows the located count: "1 of 6 results has a location"
    return $ngettext(
        "%{located} of %{total} results has a location",
        "%{located} of %{total} results have a location",
        locatedCount,
        {
            located: countFormatter.value.format(locatedCount),
            total: countFormatter.value.format(totalCount),
        },
    );
});

const noteText = computed<string | null>(() => {
    if (isLoading) {
        return null;
    }
    if (isUnavailable) {
        return $gettext("Map, in the toolbar, shows where they are.");
    }
    if (locatedCount === 0) {
        return null;
    }
    if (!isPreviewShown.value) {
        return $gettext(
            "Too few to draw a preview here. Map, in the toolbar, shows where they are.",
        );
    }
    if (hasMapFilter.value && advancedQueryAreas) {
        return $gettext(
            "The solid outline is the area you drew and the dashed outline is the advanced search's area.",
        );
    }
    if (hasMapFilter.value) {
        return $gettext(
            "The outline is the area you drew. Every result is inside it.",
        );
    }
    if (advancedQueryAreas) {
        return $gettext(
            "The dashed outline is the area from the advanced search.",
        );
    }
    if (locatedCount < totalCount) {
        return $gettext("Results without a location are not on the map.");
    }
    return null;
});

const fitBounds = computed(() =>
    combineBounds(bounds, {
        type: "FeatureCollection",
        features: [
            ...(mapFilter?.features ?? []),
            ...(advancedQueryAreas?.features ?? []),
        ],
    }),
);

watch(() => tileUrl, setSearchTiles);
watch(() => [fitBounds.value, isMapReady.value] as const, fitToResults);

onBeforeUnmount(() => {
    mapComponentRef.value?.map?.off(MAP_IDLE_EVENT, updateAttribution);
});

function onMapReady(): void {
    isMapReady.value = true;
    showAdvancedQueryAreas();
    updateAttribution();
    // Sources load their credits with their tiles
    mapComponentRef.value?.map?.on(MAP_IDLE_EVENT, updateAttribution);
}

function updateAttribution(): void {
    const map = mapComponentRef.value?.map;
    if (!map) {
        return;
    }
    attributionParts.value = parseAttributions(readMapAttributions(map));
}

function onOverlaysUpdated(): void {
    showAdvancedQueryAreas();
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
    const map = mapComponentRef.value?.map;
    if (!fitBounds.value || !map || !isMapReady.value) {
        return;
    }
    const [west, south, east, north] = fitBounds.value;
    // The map can be measured before the card's layout settles
    map.resize();
    map.fitBounds(
        [
            [west, south],
            [east, north],
        ],
        { padding: FIT_PADDING_PIXELS, maxZoom: FIT_MAX_ZOOM, animate: false },
    );
}
</script>

<template>
    <section
        class="results-location-card"
        :aria-label="$gettext('Where the results are')"
    >
        <div class="heading-row">
            <h2 class="card-heading">
                <i
                    class="pi pi-map-marker"
                    aria-hidden="true"
                />
                <span>{{ $gettext("Where the results are") }}</span>
            </h2>
            <Button
                class="filter-action"
                variant="link"
                :label="$gettext('Filter')"
                @click="emit(FILTER_BY_AREA_EVENT)"
            />
        </div>

        <div
            v-if="isPreviewShown"
            class="preview-block"
        >
            <!-- A picture only: the text below says what it shows -->
            <div
                class="preview"
                aria-hidden="true"
                :inert="true"
            >
                <MapLoadingBar
                    :map="mapComponentRef?.map"
                    :is-searching="isSearching"
                />
                <MapComponent
                    ref="mapComponent"
                    :value="hasMapFilter ? mapFilter : null"
                    :is-read-only="true"
                    :interaction-tools="[]"
                    :header-actions="[]"
                    :settings="PREVIEW_MAP_SETTINGS"
                    :feature-popup-component="SearchFeaturePopup"
                    :resolve-overlay-layers="resolveSearchOverlayLayers"
                    :resolve-map-sources="resolveSearchMapSources"
                    @update:overlays="onOverlaysUpdated"
                    @ready="onMapReady"
                />
            </div>
            <p
                v-if="attributionParts.length > 0"
                class="map-credit"
            >
                <template
                    v-for="(part, index) in attributionParts"
                    :key="index"
                >
                    <a
                        v-if="part.href"
                        :href="part.href"
                        target="_blank"
                        rel="noopener noreferrer"
                        >{{ part.text }}</a
                    >
                    <span v-else>{{ part.text }}</span>
                </template>
            </p>
        </div>

        <div class="located">
            <!-- Announced when the counts arrive after the results -->
            <p
                class="located-text"
                role="status"
            >
                {{ locatedText }}
            </p>
            <div
                v-if="hasCounts && locatedCount > 0"
                class="located-bar"
                aria-hidden="true"
            >
                <div
                    class="located-bar-fill"
                    :style="{ inlineSize: `${locatedShare}%` }"
                />
            </div>
        </div>

        <p
            v-if="noteText"
            class="note"
        >
            {{ noteText }}
        </p>
    </section>
</template>

<style scoped>
.results-location-card {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    padding: 1.6rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.6rem;
    background: var(--p-content-background);
}

.results-location-card .heading-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.8rem;
}

.results-location-card .heading-row .filter-action {
    padding: 0;
    font-size: 1.2rem;
    font-weight: 600;
}

.results-location-card .card-heading {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 700;
    letter-spacing: 0.06rem;
    text-transform: uppercase;
}

.results-location-card .card-heading .pi {
    font-size: 1.2rem;
}

.results-location-card .preview-block {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}

/* The map takes no pointer or keyboard input, so the panel scrolls over it */
.results-location-card .preview {
    /* Without this the map keeps its own minimum height, runs past the
    preview, and fits the results to space that is cut off */
    --map-component-min-height: 0;

    position: relative;
    block-size: 20rem;
    overflow: hidden;
    border-radius: 0.4rem;
    pointer-events: none;
}

.results-location-card .preview :deep(.map-component) {
    block-size: 100%;
}

/* The credit is printed under the map, so it never covers the results */
.results-location-card .preview :deep(.maplibregl-ctrl-attrib) {
    display: none;
}

.results-location-card .map-credit {
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
    line-height: 1.4;
    text-align: end;
}

.results-location-card .map-credit a {
    color: inherit;
    text-decoration: underline;
}

.results-location-card .located {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.results-location-card .located-text {
    margin: 0;
    color: var(--p-text-color);
    font-size: 1.4rem;
}

.results-location-card .located-bar {
    block-size: 0.6rem;
    overflow: hidden;
    border-radius: var(--arches-search-radius-pill);
    background: var(--p-content-border-color);
}

.results-location-card .located-bar-fill {
    block-size: 100%;
    background: var(--p-primary-color);
}

.results-location-card .note {
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.3rem;
    line-height: 1.45;
}
</style>
