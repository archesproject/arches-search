import { nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import MapLoadingBar from "@/arches_search/components/MapLoadingBar/MapLoadingBar.vue";

import { LOADING_CUE_DELAY_MILLISECONDS } from "@/arches_search/composables/useDelayedFlag.ts";
import { SEARCH_RESULTS_SOURCE } from "@/arches_search/SimpleSearch/types.ts";

import type { Map as MapLibreMap } from "maplibre-gl";

vi.mock("openvue/progressbar", () => ({
    default: {
        name: "ProgressBarStub",
        template: "<div class='progress-stub' />",
    },
}));

type Listener = (event: Record<string, unknown>) => void;

// A map that records its listeners so a test can fire its events
function createFakeMap(): {
    map: MapLibreMap;
    fire: (eventName: string, event?: Record<string, unknown>) => void;
    isSourceLoaded: ReturnType<typeof vi.fn>;
} {
    const listeners = new Map<string, Set<Listener>>();
    const isSourceLoaded = vi.fn().mockReturnValue(false);
    const map = {
        on: vi.fn((eventName: string, listener: Listener) => {
            if (!listeners.has(eventName)) {
                listeners.set(eventName, new Set());
            }
            listeners.get(eventName)!.add(listener);
        }),
        off: vi.fn((eventName: string, listener: Listener) => {
            listeners.get(eventName)?.delete(listener);
        }),
        getSource: vi.fn().mockReturnValue({}),
        isSourceLoaded,
    } as unknown as MapLibreMap;
    function fire(eventName: string, event: Record<string, unknown> = {}) {
        for (const listener of listeners.get(eventName) ?? []) {
            listener(event);
        }
    }
    return { map, fire, isSourceLoaded };
}

// Lets the cue's watcher see the change, then waits out its delay
async function passDelay(): Promise<void> {
    await nextTick();
    vi.advanceTimersByTime(LOADING_CUE_DELAY_MILLISECONDS);
    await nextTick();
}

describe("MapLoadingBar", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("shows while a search runs, after the delay", async () => {
        const wrapper = mount(MapLoadingBar, {
            props: { map: null, isSearching: true },
        });
        expect(wrapper.find(".progress-stub").exists()).toBe(false);

        await passDelay();
        expect(wrapper.find(".progress-stub").exists()).toBe(true);

        await wrapper.setProps({ isSearching: false });
        expect(wrapper.find(".progress-stub").exists()).toBe(false);
    });

    it("shows while result tiles load and hides when the map is idle", async () => {
        const { map, fire } = createFakeMap();
        const wrapper = mount(MapLoadingBar, { props: { map } });

        fire("dataloading", {
            dataType: "source",
            sourceId: SEARCH_RESULTS_SOURCE,
        });
        await passDelay();
        expect(wrapper.find(".progress-stub").exists()).toBe(true);

        fire("idle");
        await nextTick();
        expect(wrapper.find(".progress-stub").exists()).toBe(false);
    });

    it("hides once the result tiles have all loaded", async () => {
        const { map, fire, isSourceLoaded } = createFakeMap();
        const wrapper = mount(MapLoadingBar, { props: { map } });
        const resultsEvent = {
            dataType: "source",
            sourceId: SEARCH_RESULTS_SOURCE,
        };

        fire("dataloading", resultsEvent);
        await passDelay();
        expect(wrapper.find(".progress-stub").exists()).toBe(true);
        isSourceLoaded.mockReturnValue(true);
        fire("sourcedata", resultsEvent);
        await nextTick();

        expect(wrapper.find(".progress-stub").exists()).toBe(false);
    });

    it("ignores tiles loading for other sources, such as the basemap", async () => {
        const { map, fire } = createFakeMap();
        const wrapper = mount(MapLoadingBar, { props: { map } });

        fire("dataloading", { dataType: "source", sourceId: "basemap" });
        await passDelay();

        expect(wrapper.find(".progress-stub").exists()).toBe(false);
    });

    it("stops listening when it is removed", () => {
        const { map } = createFakeMap();
        const wrapper = mount(MapLoadingBar, { props: { map } });

        wrapper.unmount();

        expect(map.off).toHaveBeenCalledWith(
            "dataloading",
            expect.any(Function),
        );
        expect(map.off).toHaveBeenCalledWith("idle", expect.any(Function));
    });
});
