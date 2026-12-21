import { defineComponent } from "vue";
import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REPORT_PANEL_ID } from "@/arches_search/ResultPanels/result-panels.ts";
import { useSidePanel } from "@/arches_search/SimpleSearch/composables/useSidePanel.ts";
import { MAP_PANEL_SIZE } from "@/arches_search/SimpleSearch/utils/side-panel-sizes.ts";

const REPORT_TARGET = {
    resourceInstanceId: "resource-1",
    graphSlug: "physical_thing",
    displayName: "Iron Pyrite",
};

function mountPanel() {
    let panel: ReturnType<typeof useSidePanel> | undefined;
    const wrapper = mount(
        defineComponent({
            setup() {
                panel = useSidePanel();
                return {};
            },
            render() {
                return null;
            },
        }),
    );
    if (!panel) throw new Error("Panel did not initialize");
    return { panel, wrapper };
}

describe("side panel transitions", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("restores visibility when reopening during a close transition", () => {
        const { panel, wrapper } = mountPanel();
        panel.openAttributeFilters();
        vi.runAllTimers();
        expect(panel.isAttributeFiltersOpen.value).toBe(true);

        panel.closeSidePanel();
        expect(
            panel.sidePanelContentClass.value["side-panel-content-open"],
        ).toBe(false);
        panel.openAttributeFilters();
        expect(
            panel.sidePanelContentClass.value["side-panel-content-open"],
        ).toBe(true);
        vi.runAllTimers();
        expect(panel.isAttributeFiltersOpen.value).toBe(true);
        wrapper.unmount();
    });

    it("keeps normal switches and closes working", () => {
        const { panel, wrapper } = mountPanel();
        panel.openMapFilter();
        vi.runAllTimers();
        expect(panel.isMapFilterOpen.value).toBe(true);
        panel.closeSidePanel();
        vi.runAllTimers();
        expect(panel.isIdle.value).toBe(true);
        expect(
            panel.sidePanelContentClass.value["side-panel-content-open"],
        ).toBe(true);
        wrapper.unmount();
    });
});

describe("result panels over the side panel", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("widens a narrower side panel for the report and narrows it after", () => {
        const { panel, wrapper } = mountPanel();
        const idleSize = panel.visibleSidePanelSize.value;
        expect(idleSize).toBeLessThan(MAP_PANEL_SIZE);

        panel.resultPanelHost.open(REPORT_PANEL_ID, REPORT_TARGET);
        expect(panel.visibleSidePanelSize.value).toBe(MAP_PANEL_SIZE);

        panel.resultPanelHost.close();
        expect(panel.visibleSidePanelSize.value).toBe(idleSize);
        wrapper.unmount();
    });

    it("opens the report as wide as the map panel", () => {
        const { panel, wrapper } = mountPanel();
        panel.resultPanelHost.open(REPORT_PANEL_ID, REPORT_TARGET);
        const reportSize = panel.visibleSidePanelSize.value;
        panel.resultPanelHost.close();

        panel.openMapFilter();
        vi.runAllTimers();
        expect(panel.visibleSidePanelSize.value).toBe(reportSize);

        panel.resultPanelHost.open(REPORT_PANEL_ID, REPORT_TARGET);
        expect(panel.visibleSidePanelSize.value).toBe(reportSize);
        panel.resultPanelHost.close();
        expect(panel.visibleSidePanelSize.value).toBe(reportSize);
        expect(panel.isMapFilterOpen.value).toBe(true);
        wrapper.unmount();
    });

    it("leaves a side panel the user made wider as wide as it is", () => {
        const { panel, wrapper } = mountPanel();
        panel.openMapFilter();
        vi.runAllTimers();
        panel.onSplitterResizeEnd({ sizes: [20, 80] });

        panel.resultPanelHost.open(REPORT_PANEL_ID, REPORT_TARGET);
        expect(panel.visibleSidePanelSize.value).toBe(80);
        panel.resultPanelHost.close();
        expect(panel.visibleSidePanelSize.value).toBe(80);
        wrapper.unmount();
    });

    it("keeps a width the user chose while the report was open", () => {
        const { panel, wrapper } = mountPanel();
        panel.resultPanelHost.open(REPORT_PANEL_ID, REPORT_TARGET);
        panel.onSplitterResizeEnd({ sizes: [40, 60] });
        panel.resultPanelHost.close();
        expect(panel.visibleSidePanelSize.value).toBe(60);
        wrapper.unmount();
    });

    it("closes the report when another side panel opens", () => {
        const { panel, wrapper } = mountPanel();
        panel.resultPanelHost.open(REPORT_PANEL_ID, REPORT_TARGET);
        panel.onToggleSavedSearches();
        expect(panel.resultPanelHost.openPanel.value).toBeNull();
        vi.runAllTimers();
        expect(panel.isSavedSearchesOpen.value).toBe(true);
        wrapper.unmount();
    });

    it("uncovers, rather than closes, the side panel whose button is pressed", () => {
        const { panel, wrapper } = mountPanel();
        panel.onToggleMapFilter();
        vi.runAllTimers();
        panel.resultPanelHost.open(REPORT_PANEL_ID, REPORT_TARGET);

        panel.onToggleMapFilter();
        vi.runAllTimers();
        expect(panel.resultPanelHost.openPanel.value).toBeNull();
        expect(panel.isMapFilterOpen.value).toBe(true);
        wrapper.unmount();
    });
});
