import { computed, onWatcherCleanup, watch } from "vue";

import { useResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";
import { useSearchFilters } from "@/arches_search/SimpleSearch/composables/useSearchFilters.ts";
import { SEARCH_RESULTS_SOURCE } from "@/arches_search/SimpleSearch/types.ts";

import type { Ref, ShallowRef } from "vue";
import type { Feature } from "geojson";
import type { Map as MaplibreMap } from "maplibre-gl";
import type MapComponent from "@/arches_vue_components/components/MapComponent/MapComponent.vue";
import type { ResultsMapFocusRequest } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";

const MAP_SIZE_SETTLE_DELAY_MS = 150;

export function useResultsMapFocus(
    mapComponentRef: Readonly<
        ShallowRef<InstanceType<typeof MapComponent> | null>
    >,
    isMapReady: Readonly<Ref<boolean>>,
    // A page that draws its own results, like Advanced Search, passes its
    // tile URL; a new one means new results, so the selection is cleared
    resultsTileUrl: Readonly<Ref<string | null>> = useSearchFilters()
        .resultsTileUrl,
): void {
    const resultsMapSelection = useResultsMapSelection();

    const popupFeature = computed<Feature | null>(
        () => mapComponentRef.value?.context.popupFeature.value ?? null,
    );

    const popupSearchResultId = computed<string | null>(() => {
        const feature = popupFeature.value;
        if (
            feature !== null &&
            "source" in feature &&
            feature.source === SEARCH_RESULTS_SOURCE
        ) {
            return feature.properties?.resourceinstanceid ?? null;
        }
        return null;
    });

    watch(
        () => resultsMapSelection?.focusRequest.value ?? null,
        (focusRequest) => {
            // The marker stays through popups opened and closed on the map,
            // until the request ends, as on putting the map away
            if (focusRequest === null) {
                mapComponentRef.value?.context.clearFocusedFeature();
                return;
            }
            // Answer the click at once, even mid-flight to an earlier result:
            // stop there and take its marker away
            mapComponentRef.value?.map?.stop();
            mapComponentRef.value?.context.clearFocusedFeature();
            const abortController = new AbortController();
            onWatcherCleanup(() => {
                abortController.abort();
            });
            void focusResource(focusRequest, abortController.signal);
        },
        // A map first mounted by "Show on map" arrives after the request
        { immediate: true },
    );

    watch(resultsTileUrl, clearSelection);

    watch(popupFeature, syncPinWithPopup);

    watch(
        () => resultsMapSelection?.pinnedResourceId.value ?? null,
        (pinnedResourceId) => {
            if (
                pinnedResourceId === null &&
                popupSearchResultId.value !== null
            ) {
                mapComponentRef.value?.context.closeFeaturePopup();
            }
        },
    );

    function syncPinWithPopup(): void {
        if (!resultsMapSelection) {
            return;
        }

        const searchResultId = popupSearchResultId.value;
        if (searchResultId !== null) {
            resultsMapSelection.selectedResourceId.value = searchResultId;
            resultsMapSelection.pinnedResourceId.value = searchResultId;
            return;
        }

        if (popupFeature.value !== null) {
            resultsMapSelection.selectedResourceId.value = null;
        }
        resultsMapSelection.unpin();
    }

    async function focusResource(
        focusRequest: ResultsMapFocusRequest,
        abortSignal: AbortSignal,
    ): Promise<void> {
        if (!resultsMapSelection) {
            return;
        }
        // Fetched while the map gets ready rather than after
        const descriptorRequest = resultsMapSelection.loadResourceDescriptor(
            focusRequest.resourceId,
        );
        // A map already on screen has no size to settle into
        const wasMapShown = isMapReady.value && isMapShown();
        try {
            await waitForMapReady(abortSignal);
            const map = mapComponentRef.value?.map;
            const context = mapComponentRef.value?.context;
            if (!map || !context || abortSignal.aborted) {
                return;
            }

            const didMapResize = wasMapShown
                ? false
                : await waitForMapSizeToSettle(map, abortSignal);
            if (abortSignal.aborted) {
                return;
            }

            const descriptor = await descriptorRequest;
            if (abortSignal.aborted) {
                return;
            }

            const features = descriptor.geometries.flatMap(
                (descriptorGeometry) => descriptorGeometry.geom.features,
            );

            if (popupSearchResultId.value !== focusRequest.resourceId) {
                context.closeFeaturePopup();
            }
            context.fitToFeatures(features, { animate: !didMapResize });
            context.showFocusedFeature(
                features.map((feature) => feature.geometry),
            );
        } catch (error) {
            if (!abortSignal.aborted) {
                console.error("Failed to show the resource on the map:", error);
            }
        }
    }

    function clearSelection(): void {
        if (resultsMapSelection) {
            resultsMapSelection.focusRequest.value = null;
            resultsMapSelection.selectedResourceId.value = null;
        }
        mapComponentRef.value?.context.closeFeaturePopup();
        mapComponentRef.value?.context.clearFeatureHighlight();
        mapComponentRef.value?.context.clearFocusedFeature();
    }

    function isMapShown(): boolean {
        const container = mapComponentRef.value?.map?.getContainer();
        if (!container) {
            return false;
        }
        const { width, height } = container.getBoundingClientRect();
        return width > 0 && height > 0;
    }

    function waitForMapReady(abortSignal: AbortSignal): Promise<void> {
        if (isMapReady.value) {
            return Promise.resolve();
        }
        return new Promise((resolve) => {
            const stopWatching = watch(isMapReady, (ready) => {
                if (ready) {
                    finish();
                }
            });

            function finish(): void {
                stopWatching();
                resolve();
            }

            abortSignal.addEventListener("abort", finish, { once: true });
        });
    }

    function waitForMapSizeToSettle(
        map: MaplibreMap,
        abortSignal: AbortSignal,
    ): Promise<boolean> {
        return new Promise((resolve) => {
            let settleTimeout: ReturnType<typeof setTimeout> | undefined;
            let didMapResize = false;

            function restartSettleTimer(): void {
                clearTimeout(settleTimeout);
                settleTimeout = setTimeout(
                    finishOnceVisible,
                    MAP_SIZE_SETTLE_DELAY_MS,
                );
            }

            function onMapResize(): void {
                didMapResize = true;
                restartSettleTimer();
            }

            function finishOnceVisible(): void {
                const { width, height } = map
                    .getContainer()
                    .getBoundingClientRect();
                if (width > 0 && height > 0) {
                    finish();
                }
            }

            function finish(): void {
                clearTimeout(settleTimeout);
                map.off("resize", onMapResize);
                resolve(didMapResize);
            }

            map.on("resize", onMapResize);
            abortSignal.addEventListener("abort", finish, { once: true });
            restartSettleTimer();
        });
    }
}
