import { computed, onUnmounted, ref, watch } from "vue";

import { debounce } from "es-toolkit";

import {
    BUFFER_INPUT_DEBOUNCE_MILLISECONDS,
    METERS,
} from "@/arches_vue_components/components/MapComponent/constants.ts";

import type { ComputedRef, Ref } from "vue";
import type { Feature } from "geojson";
import type { MapContext } from "@/arches_vue_components/components/MapComponent/types.ts";

export interface SelectedFeatureBuffer {
    bufferDistance: Ref<number | null>;
    bufferUnits: Ref<string>;
    hasBuffer: ComputedRef<boolean>;
    clearBuffer: () => void;
}

function bufferDistanceOf(feature: Feature | undefined): number {
    return Number(feature?.properties?.buffer_distance) || 0;
}

/**
 * Buffer inputs that are applied to drawn geometries as soon as a distance
 * and units are set, without an Apply step.
 *
 * - Changing the inputs re-buffers the selected geometry (debounced, as the
 *   map tools panel does). Emptying the distance removes its buffer.
 * - A newly drawn geometry gets the buffer currently in the inputs.
 * - Selecting an existing geometry loads its own buffer into the inputs.
 */
export function useSelectedFeatureBuffer(
    context: Pick<
        MapContext,
        "drawnFeatures" | "selectedDrawnFeature" | "setBufferForFeature"
    >,
): SelectedFeatureBuffer {
    const { drawnFeatures, selectedDrawnFeature, setBufferForFeature } =
        context;

    const bufferDistance = ref<number | null>(null);
    const bufferUnits = ref<string>(METERS);

    const applyBufferDebounced = debounce(
        (feature: Feature, distance: number, units: string) => {
            setBufferForFeature(feature, distance, units);
        },
        BUFFER_INPUT_DEBOUNCE_MILLISECONDS,
    );

    const hasBuffer = computed(() => (bufferDistance.value ?? 0) > 0);

    // drawnFeatures is replaced on every update, so read buffers from it
    // rather than from the selected feature object.
    function findDrawnFeature(featureId: Feature["id"]): Feature | undefined {
        return drawnFeatures.value.find((feature) => feature.id === featureId);
    }

    function inputsMatchBufferOf(feature: Feature | undefined): boolean {
        const inputDistance = bufferDistance.value ?? 0;
        if (inputDistance !== bufferDistanceOf(feature)) {
            return false;
        }
        return (
            inputDistance === 0 ||
            feature?.properties?.buffer_units === bufferUnits.value
        );
    }

    function loadBufferOf(feature: Feature | undefined): void {
        const distance = bufferDistanceOf(feature);
        bufferDistance.value = distance > 0 ? distance : null;
        if (distance > 0 && feature?.properties?.buffer_units) {
            bufferUnits.value = feature.properties.buffer_units;
        }
    }

    watch([bufferDistance, bufferUnits], () => {
        const selectedFeatureId = selectedDrawnFeature.value?.id;
        if (selectedFeatureId === undefined) {
            return;
        }
        const feature = findDrawnFeature(selectedFeatureId);
        if (!feature || inputsMatchBufferOf(feature)) {
            applyBufferDebounced.cancel();
            return;
        }
        applyBufferDebounced(
            feature,
            bufferDistance.value ?? 0,
            bufferUnits.value,
        );
    });

    watch(
        [selectedDrawnFeature, drawnFeatures],
        ([selected, features], [previousSelected, previousFeatures]) => {
            const previousIds = new Set(
                (previousFeatures ?? []).map((feature) => feature.id),
            );
            const newFeatures = features.filter(
                (feature) => !previousIds.has(feature.id),
            );

            if (hasBuffer.value) {
                for (const feature of newFeatures) {
                    if (bufferDistanceOf(feature) === 0) {
                        setBufferForFeature(
                            feature,
                            bufferDistance.value!,
                            bufferUnits.value,
                        );
                    }
                }
            }

            const selectionChanged = selected?.id !== previousSelected?.id;
            const isNewlyDrawn = newFeatures.some(
                (feature) => feature.id === selected?.id,
            );
            if (selected && selectionChanged && !isNewlyDrawn) {
                // Finish a pending change for the previous geometry first.
                applyBufferDebounced.flush();
                loadBufferOf(findDrawnFeature(selected.id));
            }
        },
    );

    onUnmounted(() => {
        applyBufferDebounced.flush();
    });

    function clearBuffer(): void {
        applyBufferDebounced.cancel();
        bufferDistance.value = null;
        const selectedFeatureId = selectedDrawnFeature.value?.id;
        const feature =
            selectedFeatureId === undefined
                ? undefined
                : findDrawnFeature(selectedFeatureId);
        if (feature && bufferDistanceOf(feature) > 0) {
            setBufferForFeature(feature, 0, bufferUnits.value);
        }
    }

    return { bufferDistance, bufferUnits, hasBuffer, clearBuffer };
}
