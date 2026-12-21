import { defineComponent, h, nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import ResultPanelOverlay from "@/arches_search/ResultPanels/ResultPanelOverlay.vue";
import { provideResultPanelHost } from "@/arches_search/ResultPanels/composables/useResultPanelHost.ts";
import { REPORT_PANEL_ID } from "@/arches_search/ResultPanels/result-panels.ts";

import type { ResultPanelHost } from "@/arches_search/ResultPanels/composables/useResultPanelHost.ts";

const TARGET = {
    resourceInstanceId: "resource-1",
    graphSlug: "physical_thing",
    displayName: "Iron Pyrite",
};

const PanelStub = defineComponent({
    props: { target: { type: Object, default: null } },
    emits: ["close"],
    setup(props, { emit }) {
        return () =>
            h(
                "button",
                { class: "panel-stub", onClick: () => emit("close") },
                props.target?.displayName ?? "whole result set",
            );
    },
});

function mountOverlay(): {
    host: ResultPanelHost;
    wrapper: ReturnType<typeof mount>;
} {
    let host: ResultPanelHost | null = null;
    const wrapper = mount(
        defineComponent({
            setup() {
                host = provideResultPanelHost([
                    {
                        id: REPORT_PANEL_ID,
                        component: PanelStub,
                        minSidePanelSize: 50,
                    },
                ]);
                return () => h(ResultPanelOverlay, { host: host! });
            },
        }),
        { global: { stubs: { transition: false } } },
    );
    return { host: host!, wrapper };
}

describe("ResultPanelOverlay", () => {
    it("shows nothing while no panel is open", () => {
        const { wrapper } = mountOverlay();
        expect(wrapper.find(".result-panel-overlay").exists()).toBe(false);
    });

    it("shows the open panel with its result", async () => {
        const { host, wrapper } = mountOverlay();
        host.open(REPORT_PANEL_ID, TARGET);
        await nextTick();
        expect(wrapper.find(".panel-stub").text()).toBe("Iron Pyrite");
    });

    it("switches to another result in place", async () => {
        const { host, wrapper } = mountOverlay();
        host.open(REPORT_PANEL_ID, TARGET);
        await nextTick();
        host.open(REPORT_PANEL_ID, { ...TARGET, displayName: "Galena" });
        await nextTick();
        expect(wrapper.findAll(".panel-stub")).toHaveLength(1);
        expect(wrapper.find(".panel-stub").text()).toBe("Galena");
    });

    it("closes when the panel asks to", async () => {
        const { host, wrapper } = mountOverlay();
        host.open(REPORT_PANEL_ID, TARGET);
        await nextTick();
        await wrapper.find(".panel-stub").trigger("click");
        expect(host.openPanel.value).toBeNull();
    });

    it("closes on Escape", async () => {
        const { host, wrapper } = mountOverlay();
        host.open(REPORT_PANEL_ID, TARGET);
        await nextTick();
        await wrapper.find(".result-panel-overlay").trigger("keydown.esc");
        expect(host.openPanel.value).toBeNull();
    });
});
