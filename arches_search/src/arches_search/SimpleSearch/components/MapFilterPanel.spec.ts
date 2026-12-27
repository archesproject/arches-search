import { defineComponent, h, ref } from "vue";
import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import MapFilterPanel from "@/arches_search/SimpleSearch/components/MapFilterPanel.vue";

import type { FeatureCollection } from "geojson";

const MAP_TOOLS_NAME = "Filters";
const OTHER_TOOL_NAME = "legend";

// MapLibre can't render in jsdom, so the map is a stand-in that exposes the
// panel controls MapFilterPanel uses and emits "ready" when asked.
const mapStub = vi.hoisted(() => ({
    openPanel: vi.fn(),
    activeToolName: null as unknown as { value: string | null },
}));

vi.mock(
    "@/arches_vue_components/components/MapComponent/MapComponent.vue",
    () => ({
        default: defineComponent({
            name: "MapComponentStub",
            props: { interactionTools: { type: Array, default: null } },
            emits: ["ready"],
            setup(_, { expose }) {
                expose({
                    openPanel: (toolName: string) => {
                        mapStub.openPanel(toolName);
                        mapStub.activeToolName.value = toolName;
                    },
                    activeToolName: mapStub.activeToolName,
                    context: null,
                    map: null,
                });
                return () => h("div", { class: "map-component-stub" });
            },
        }),
    }),
);

vi.mock(
    "@/arches_vue_components/components/MapComponent/components/MapToolsPanel/MapToolsPanel.vue",
    () => ({ default: { name: "MapToolsPanelStub", render: () => null } }),
);

vi.mock(
    "@/arches_vue_components/components/MapComponent/composables/useDefaultMapInteractionTools.ts",
    async () => {
        const { default: MapToolsPanel } = await import(
            "@/arches_vue_components/components/MapComponent/components/MapToolsPanel/MapToolsPanel.vue"
        );
        return {
            useDefaultMapInteractionTools: () => [
                { name: "Map Tools", component: MapToolsPanel },
                { name: OTHER_TOOL_NAME, component: {} },
            ],
        };
    },
);

vi.mock(
    "@/arches_vue_components/components/MapComponent/composables/useMapContext.ts",
    () => ({ resolveDefaultOverlayLayers: () => [] }),
);

vi.mock(
    "@/arches_search/SimpleSearch/composables/useResultsMapFocus.ts",
    () => ({
        useResultsMapFocus: vi.fn(),
    }),
);

vi.mock(
    "@/arches_search/SimpleSearch/composables/useResultsMapHover.ts",
    () => ({
        useResultsMapHover: () => ({
            addResultsHoverLayers: vi.fn(),
            listenForResultsHover: vi.fn(),
        }),
    }),
);

const advancedQueryAreas = ref<FeatureCollection | null>(null);

vi.mock("@/arches_search/SimpleSearch/composables/useSearchFilters.ts", () => ({
    useSearchFilters: () => ({
        advancedQueryAreas,
        resultsTileUrl: ref(null),
    }),
}));

function mountPanel(props: { isVisible: boolean; openToolsOnShow: boolean }) {
    return mount(MapFilterPanel, {
        props: { modelValue: null, ...props },
        global: { stubs: { SidePanelHeader: true } },
    });
}

function emitMapReady(wrapper: ReturnType<typeof mountPanel>): void {
    wrapper.findComponent({ name: "MapComponentStub" }).vm.$emit("ready");
}

describe("MapFilterPanel tools", () => {
    it("labels Map Tools as Filters and keeps the other tools", () => {
        const wrapper = mountPanel({ isVisible: true, openToolsOnShow: false });

        const tools = wrapper
            .findComponent({ name: "MapComponentStub" })
            .props("interactionTools") as { name: string }[];

        expect(tools.map((tool) => tool.name)).toEqual([
            MAP_TOOLS_NAME,
            OTHER_TOOL_NAME,
        ]);
    });
});

describe("MapFilterPanel Map Tools on open", () => {
    beforeEach(() => {
        mapStub.openPanel.mockClear();
        mapStub.activeToolName = ref<string | null>(null);
    });

    it("opens Map Tools when the map loads visible to draw a filter", () => {
        const wrapper = mountPanel({ isVisible: true, openToolsOnShow: true });
        emitMapReady(wrapper);

        expect(mapStub.openPanel).toHaveBeenCalledWith(MAP_TOOLS_NAME);
    });

    it("leaves Map Tools closed when the map loads visible to view results", () => {
        const wrapper = mountPanel({ isVisible: true, openToolsOnShow: false });
        emitMapReady(wrapper);

        expect(mapStub.openPanel).not.toHaveBeenCalled();
        expect(mapStub.activeToolName.value).toBeNull();
    });

    it("does nothing while the map loads hidden", () => {
        const wrapper = mountPanel({ isVisible: false, openToolsOnShow: true });
        emitMapReady(wrapper);

        expect(mapStub.openPanel).not.toHaveBeenCalled();
    });

    it("opens Map Tools each time it is shown to draw a filter", async () => {
        const wrapper = mountPanel({ isVisible: false, openToolsOnShow: true });
        emitMapReady(wrapper);

        await wrapper.setProps({ isVisible: true });

        expect(mapStub.openPanel).toHaveBeenCalledWith(MAP_TOOLS_NAME);
    });

    it("closes Map Tools left open when shown to view results", async () => {
        const wrapper = mountPanel({ isVisible: true, openToolsOnShow: true });
        emitMapReady(wrapper);
        await wrapper.setProps({ isVisible: false, openToolsOnShow: false });

        await wrapper.setProps({ isVisible: true });

        expect(mapStub.activeToolName.value).toBeNull();
    });

    it("leaves another open panel alone when shown to view results", async () => {
        const wrapper = mountPanel({
            isVisible: false,
            openToolsOnShow: false,
        });
        emitMapReady(wrapper);
        mapStub.activeToolName.value = OTHER_TOOL_NAME;

        await wrapper.setProps({ isVisible: true });

        expect(mapStub.activeToolName.value).toBe(OTHER_TOOL_NAME);
    });

    it("opens Map Tools on request while already visible", () => {
        const wrapper = mountPanel({ isVisible: true, openToolsOnShow: false });
        emitMapReady(wrapper);

        (wrapper.vm as unknown as { openMapTools: () => void }).openMapTools();

        expect(mapStub.openPanel).toHaveBeenCalledWith(MAP_TOOLS_NAME);
    });
});

describe("MapFilterPanel advanced search areas", () => {
    beforeEach(() => {
        advancedQueryAreas.value = null;
    });

    it("has no note without areas from an advanced search", () => {
        const wrapper = mountPanel({ isVisible: true, openToolsOnShow: false });

        expect(wrapper.find(".advanced-query-areas-note").exists()).toBe(false);
    });

    it("says where to edit areas from an advanced search", () => {
        advancedQueryAreas.value = {
            type: "FeatureCollection",
            features: [
                {
                    type: "Feature",
                    properties: {},
                    geometry: { type: "Point", coordinates: [0, 0] },
                },
            ],
        };
        const wrapper = mountPanel({ isVisible: true, openToolsOnShow: false });

        expect(wrapper.find(".advanced-query-areas-note").text()).toContain(
            "Edit them in Advanced Search",
        );
    });
});
