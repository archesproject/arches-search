import { shallowRef } from "vue";
import { describe, expect, it, vi } from "vitest";

import { useResultsMapDensity } from "@/arches_search/SimpleSearch/composables/useResultsMapDensity.ts";

import type MapComponent from "@/arches_vue_components/components/MapComponent/MapComponent.vue";

describe("clicking search results on the map", () => {
    it("zooms into a square counting several results", () => {
        const map = { on: vi.fn(), easeTo: vi.fn(), getZoom: () => 4 };
        const { listenForDensityClicks } = useResultsMapDensity(
            shallowRef({ map } as unknown as InstanceType<typeof MapComponent>),
        );
        listenForDensityClicks();
        const [eventName, layerId, handler] = map.on.mock.calls[0];
        handler({ lngLat: { lng: 1, lat: 2 }, target: map });

        expect([eventName, layerId]).toEqual([
            "click",
            "arches-search-results-density",
        ]);
        expect(map.easeTo).toHaveBeenCalledWith({
            center: { lng: 1, lat: 2 },
            zoom: 6,
        });
    });
});
