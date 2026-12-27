import { effectScope, nextTick, ref, shallowRef } from "vue";
import { describe, expect, it, vi } from "vitest";

import { useSelectLastRemainingFeature } from "@/arches_search/SearchLanding/components/MapTab/components/SpatialFilterPanel/composables/useSelectLastRemainingFeature.ts";

import type { Feature } from "geojson";

function makeFeature(id: string): Feature {
    return {
        id,
        type: "Feature",
        geometry: { type: "Point", coordinates: [0, 0] },
        properties: {},
    };
}

function setUp(initialFeatures: Feature[], selected: Feature | null = null) {
    const drawnFeatures = shallowRef<Feature[]>(initialFeatures);
    const selectedDrawnFeature = ref<Feature | null>(selected);
    const selectDrawnFeature = vi.fn((feature: Feature) => {
        selectedDrawnFeature.value = feature;
    });
    effectScope().run(() =>
        useSelectLastRemainingFeature({
            drawnFeatures,
            selectedDrawnFeature,
            selectDrawnFeature,
        }),
    );
    return { drawnFeatures, selectedDrawnFeature, selectDrawnFeature };
}

// Deleting a geometry in the map context clears the selection first.
async function deleteFeature(
    context: ReturnType<typeof setUp>,
    featureId: string,
): Promise<void> {
    context.selectedDrawnFeature.value = null;
    context.drawnFeatures.value = context.drawnFeatures.value.filter(
        (feature) => feature.id !== featureId,
    );
    await nextTick();
}

describe("useSelectLastRemainingFeature", () => {
    it("selects the last geometry left after deleting the second to last", async () => {
        const remaining = makeFeature("b");
        const context = setUp([makeFeature("a"), remaining]);

        await deleteFeature(context, "a");

        expect(context.selectDrawnFeature).toHaveBeenCalledWith(remaining);
        expect(context.selectedDrawnFeature.value?.id).toBe("b");
    });

    it("leaves the selection alone while more than one geometry remains", async () => {
        const context = setUp([
            makeFeature("a"),
            makeFeature("b"),
            makeFeature("c"),
        ]);

        await deleteFeature(context, "a");

        expect(context.selectDrawnFeature).not.toHaveBeenCalled();
    });

    it("does nothing when the last geometry is deleted", async () => {
        const context = setUp([makeFeature("a")]);

        await deleteFeature(context, "a");

        expect(context.selectDrawnFeature).not.toHaveBeenCalled();
    });

    it("does not select the first geometry when it is drawn", async () => {
        const context = setUp([]);

        context.drawnFeatures.value = [makeFeature("a")];
        await nextTick();

        expect(context.selectDrawnFeature).not.toHaveBeenCalled();
    });

    it("keeps an existing selection", async () => {
        const remaining = makeFeature("b");
        const context = setUp([makeFeature("a"), remaining]);
        context.drawnFeatures.value = [remaining];
        context.selectedDrawnFeature.value = remaining;
        await nextTick();

        expect(context.selectDrawnFeature).not.toHaveBeenCalled();
    });
});
