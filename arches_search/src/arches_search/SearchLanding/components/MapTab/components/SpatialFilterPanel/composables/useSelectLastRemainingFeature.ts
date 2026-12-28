import { watch } from "vue";

import type { MapContext } from "@/arches_vue_components/components/MapComponent/types.ts";

/**
 * Deleting a drawn geometry clears the selection. When that leaves a single
 * geometry, select it, so the buffer inputs and highlight follow the only
 * geometry left in the search.
 */
export function useSelectLastRemainingFeature(
    context: Pick<
        MapContext,
        "drawnFeatures" | "selectedDrawnFeature" | "selectDrawnFeature"
    >,
): void {
    const { drawnFeatures, selectedDrawnFeature, selectDrawnFeature } = context;

    watch(drawnFeatures, (features, previousFeatures) => {
        const wasFeatureRemoved =
            features.length < (previousFeatures?.length ?? 0);
        if (
            wasFeatureRemoved &&
            features.length === 1 &&
            selectedDrawnFeature.value === null
        ) {
            selectDrawnFeature(features[0]);
        }
    });
}
