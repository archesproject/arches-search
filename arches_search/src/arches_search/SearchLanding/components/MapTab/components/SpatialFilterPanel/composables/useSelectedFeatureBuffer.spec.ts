import { defineComponent, nextTick, ref, shallowRef } from "vue";
import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSelectedFeatureBuffer } from "@/arches_search/SearchLanding/components/MapTab/components/SpatialFilterPanel/composables/useSelectedFeatureBuffer.ts";
import {
    BUFFER_INPUT_DEBOUNCE_MILLISECONDS,
    KILOMETERS,
    METERS,
} from "@/arches_vue_components/components/MapComponent/constants.ts";

import type { Feature } from "geojson";
import type { SelectedFeatureBuffer } from "@/arches_search/SearchLanding/components/MapTab/components/SpatialFilterPanel/composables/useSelectedFeatureBuffer.ts";

function makeFeature(id: string, bufferDistance = 0, bufferUnits = METERS) {
    return {
        id,
        type: "Feature",
        geometry: { type: "Point", coordinates: [0, 0] },
        properties: {
            buffer_distance: bufferDistance,
            buffer_units: bufferUnits,
        },
    } as Feature;
}

// Stands in for the map context: like the real one, setting a buffer
// re-reads every drawn feature into a new array.
function makeContext(initialFeatures: Feature[] = []) {
    const drawnFeatures = shallowRef<Feature[]>(initialFeatures);
    const selectedDrawnFeature = ref<Feature | null>(null);
    const setBufferForFeature = vi.fn(
        (feature: Feature, distance: number, units: string) => {
            drawnFeatures.value = drawnFeatures.value.map((drawnFeature) =>
                drawnFeature.id === feature.id
                    ? makeFeature(String(feature.id), distance, units)
                    : drawnFeature,
            );
        },
    );
    return { drawnFeatures, selectedDrawnFeature, setBufferForFeature };
}

function setUp(context: ReturnType<typeof makeContext>) {
    let buffer: SelectedFeatureBuffer | undefined;
    const wrapper = mount(
        defineComponent({
            setup() {
                buffer = useSelectedFeatureBuffer(context);
                return () => null;
            },
        }),
    );
    return { buffer: buffer!, wrapper };
}

function drawFeature(
    context: ReturnType<typeof makeContext>,
    feature: Feature,
) {
    context.selectedDrawnFeature.value = feature;
    context.drawnFeatures.value = [...context.drawnFeatures.value, feature];
}

describe("useSelectedFeatureBuffer", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("starts with no buffer, so Clear is disabled", () => {
        const { buffer } = setUp(makeContext());

        expect(buffer.bufferDistance.value).toBeNull();
        expect(buffer.hasBuffer.value).toBe(false);
    });

    it("applies the buffer to the selected geometry once a distance is entered", async () => {
        const context = makeContext();
        const { buffer } = setUp(context);
        drawFeature(context, makeFeature("a"));
        await nextTick();

        buffer.bufferDistance.value = 250;
        await nextTick();
        expect(context.setBufferForFeature).not.toHaveBeenCalled();
        vi.advanceTimersByTime(BUFFER_INPUT_DEBOUNCE_MILLISECONDS);

        expect(context.setBufferForFeature).toHaveBeenCalledWith(
            expect.objectContaining({ id: "a" }),
            250,
            METERS,
        );
        expect(buffer.hasBuffer.value).toBe(true);
    });

    it("re-applies the buffer when the units change", async () => {
        const context = makeContext();
        const { buffer } = setUp(context);
        drawFeature(context, makeFeature("a"));
        await nextTick();
        buffer.bufferDistance.value = 2;
        await nextTick();
        vi.advanceTimersByTime(BUFFER_INPUT_DEBOUNCE_MILLISECONDS);

        buffer.bufferUnits.value = KILOMETERS;
        await nextTick();
        vi.advanceTimersByTime(BUFFER_INPUT_DEBOUNCE_MILLISECONDS);

        expect(context.setBufferForFeature).toHaveBeenLastCalledWith(
            expect.objectContaining({ id: "a" }),
            2,
            KILOMETERS,
        );
    });

    it("gives a newly drawn geometry the buffer already entered", async () => {
        const context = makeContext();
        const { buffer } = setUp(context);
        buffer.bufferDistance.value = 50;
        await nextTick();

        drawFeature(context, makeFeature("a"));
        await nextTick();

        expect(context.setBufferForFeature).toHaveBeenCalledWith(
            expect.objectContaining({ id: "a" }),
            50,
            METERS,
        );
        expect(buffer.bufferDistance.value).toBe(50);
    });

    it("loads an existing geometry's buffer when it is selected", async () => {
        const buffered = makeFeature("a", 3, KILOMETERS);
        const unbuffered = makeFeature("b");
        const context = makeContext([buffered, unbuffered]);
        const { buffer } = setUp(context);

        context.selectedDrawnFeature.value = buffered;
        await nextTick();
        expect(buffer.bufferDistance.value).toBe(3);
        expect(buffer.bufferUnits.value).toBe(KILOMETERS);

        context.selectedDrawnFeature.value = unbuffered;
        await nextTick();
        expect(buffer.bufferDistance.value).toBeNull();
        vi.advanceTimersByTime(BUFFER_INPUT_DEBOUNCE_MILLISECONDS);
        expect(context.setBufferForFeature).not.toHaveBeenCalled();
    });

    it("removes the buffer from the selected geometry on Clear", async () => {
        const buffered = makeFeature("a", 3, KILOMETERS);
        const context = makeContext([buffered]);
        const { buffer } = setUp(context);
        context.selectedDrawnFeature.value = buffered;
        await nextTick();

        buffer.clearBuffer();
        await nextTick();
        vi.advanceTimersByTime(BUFFER_INPUT_DEBOUNCE_MILLISECONDS);

        expect(context.setBufferForFeature).toHaveBeenCalledTimes(1);
        expect(context.setBufferForFeature).toHaveBeenCalledWith(
            expect.objectContaining({ id: "a" }),
            0,
            KILOMETERS,
        );
        expect(buffer.bufferDistance.value).toBeNull();
        expect(buffer.hasBuffer.value).toBe(false);
    });

    it("removes the buffer when the distance is emptied", async () => {
        const buffered = makeFeature("a", 3);
        const context = makeContext([buffered]);
        const { buffer } = setUp(context);
        context.selectedDrawnFeature.value = buffered;
        await nextTick();

        buffer.bufferDistance.value = null;
        await nextTick();
        vi.advanceTimersByTime(BUFFER_INPUT_DEBOUNCE_MILLISECONDS);

        expect(context.setBufferForFeature).toHaveBeenCalledWith(
            expect.objectContaining({ id: "a" }),
            0,
            METERS,
        );
    });

    it("finishes a pending change on the previous geometry when the selection changes", async () => {
        const first = makeFeature("a");
        const second = makeFeature("b");
        const context = makeContext([first, second]);
        const { buffer } = setUp(context);
        context.selectedDrawnFeature.value = first;
        await nextTick();

        buffer.bufferDistance.value = 75;
        await nextTick();
        context.selectedDrawnFeature.value = second;
        await nextTick();

        expect(context.setBufferForFeature).toHaveBeenCalledTimes(1);
        expect(context.setBufferForFeature).toHaveBeenCalledWith(
            expect.objectContaining({ id: "a" }),
            75,
            METERS,
        );
    });

    it("does nothing with no geometry selected", async () => {
        const context = makeContext();
        const { buffer } = setUp(context);

        buffer.bufferDistance.value = 10;
        await nextTick();
        vi.advanceTimersByTime(BUFFER_INPUT_DEBOUNCE_MILLISECONDS);

        expect(context.setBufferForFeature).not.toHaveBeenCalled();
        expect(buffer.hasBuffer.value).toBe(true);
    });
});
