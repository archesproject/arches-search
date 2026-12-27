import { defineComponent, h, inject } from "vue";
import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REPORT_PANEL_ID } from "@/arches_search/ResultPanels/result-panels.ts";
import { useRelatedResourceIds } from "@/arches_search/SimpleSearch/composables/useRelatedResourceIds.ts";
import { useSidePanel } from "@/arches_search/SimpleSearch/composables/useSidePanel.ts";
import {
    MAP_PANEL_SIZE,
    REPORT_PANEL_SIZE,
} from "@/arches_search/SimpleSearch/side-panel-sizes.ts";

import type { ComputedRef } from "vue";
import type { ResultPanelDefinition } from "@/arches_search/ResultPanels/types.ts";
import type { RelatedResource } from "@/arches_search/SimpleSearch/composables/useSidePanel.ts";

const REPORT_TARGET = {
    resourceInstanceId: "resource-1",
    graphSlug: "physical_thing",
    displayName: "Iron Pyrite",
};

function mountPanel(resultPanelDefinitions?: ResultPanelDefinition[]) {
    let panel: ReturnType<typeof useSidePanel> | undefined;
    const wrapper = mount(
        defineComponent({
            setup() {
                panel = useSidePanel(resultPanelDefinitions);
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

    it("opens the saved searches panel, and keeps it open when asked again", () => {
        const { panel, wrapper } = mountPanel();
        panel.openSavedSearches();
        vi.runAllTimers();
        expect(panel.isSavedSearchesOpen.value).toBe(true);
        panel.openSavedSearches();
        vi.runAllTimers();
        expect(panel.isSavedSearchesOpen.value).toBe(true);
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
        expect(idleSize).toBeLessThan(REPORT_PANEL_SIZE);

        panel.resultPanelHost.open(REPORT_PANEL_ID, REPORT_TARGET);
        expect(panel.visibleSidePanelSize.value).toBe(REPORT_PANEL_SIZE);

        panel.resultPanelHost.close();
        expect(panel.visibleSidePanelSize.value).toBe(idleSize);
        wrapper.unmount();
    });

    it("opens the map at its configured width", () => {
        const { panel, wrapper } = mountPanel();
        panel.openMapFilter();
        vi.runAllTimers();
        expect(panel.visibleSidePanelSize.value).toBe(MAP_PANEL_SIZE);
        wrapper.unmount();
    });

    it("opens the operand panel at a width its editor asks for", () => {
        const { panel, wrapper } = mountPanel();
        panel.openOperandPanel();
        vi.runAllTimers();
        const defaultSize = panel.visibleSidePanelSize.value;

        panel.openOperandPanel(MAP_PANEL_SIZE);
        expect(panel.visibleSidePanelSize.value).toBe(MAP_PANEL_SIZE);

        panel.openOperandPanel();
        expect(panel.visibleSidePanelSize.value).toBe(defaultSize);
        wrapper.unmount();
    });

    it("keeps a width the user chose when the same editor opens again", () => {
        const { panel, wrapper } = mountPanel();
        panel.openOperandPanel(MAP_PANEL_SIZE);
        vi.runAllTimers();
        panel.onSplitterResize({ sizes: [30, 70] });

        panel.openOperandPanel(MAP_PANEL_SIZE);
        expect(panel.visibleSidePanelSize.value).toBe(70);
        wrapper.unmount();
    });

    it("covers the map at the wider of the two widths, then gives it back", () => {
        const { panel, wrapper } = mountPanel();
        panel.openMapFilter();
        vi.runAllTimers();

        panel.resultPanelHost.open(REPORT_PANEL_ID, REPORT_TARGET);
        expect(panel.visibleSidePanelSize.value).toBe(
            Math.max(MAP_PANEL_SIZE, REPORT_PANEL_SIZE),
        );
        panel.resultPanelHost.close();
        expect(panel.visibleSidePanelSize.value).toBe(MAP_PANEL_SIZE);
        expect(panel.isMapFilterOpen.value).toBe(true);
        wrapper.unmount();
    });

    it("opens a project's own result panel at the width it sets", () => {
        const { panel, wrapper } = mountPanel([
            {
                id: "result-set-summary",
                component: { render: () => null },
                minSidePanelSize: 72,
            },
        ]);
        panel.resultPanelHost.open("result-set-summary");
        expect(panel.visibleSidePanelSize.value).toBe(72);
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

describe("related resource ids", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("tells results which resources are in the related resources panel", () => {
        let panel: ReturnType<typeof useSidePanel> | undefined;
        let relatedResourceIds: ComputedRef<string[]> | null = null;
        let viewRelatedResource: ((resource: RelatedResource) => void) | null =
            null;
        // A plain function child reads what the panel's host provides
        function ResultStub(): null {
            relatedResourceIds = useRelatedResourceIds();
            viewRelatedResource = inject("viewRelatedResource", null);
            return null;
        }
        const wrapper = mount({
            setup() {
                panel = useSidePanel();
                return () => h(ResultStub);
            },
        });
        if (!panel) throw new Error("Panel did not initialize");
        const readIds = (): string[] | undefined =>
            (relatedResourceIds as ComputedRef<string[]> | null)?.value;

        expect(readIds()).toEqual([]);
        (viewRelatedResource as ((resource: RelatedResource) => void) | null)?.(
            {
                id: "resource-1",
                title: "Iron Pyrite",
            },
        );
        vi.runAllTimers();
        expect(readIds()).toEqual(["resource-1"]);
        panel.closeSidePanel();
        vi.runAllTimers();
        expect(readIds()).toEqual([]);
        wrapper.unmount();
    });
});

describe("Escape on a side panel", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    function escapeFrom(target: Element): KeyboardEvent {
        const event = new KeyboardEvent("keydown", {
            key: "Escape",
            bubbles: true,
            cancelable: true,
        });
        Object.defineProperty(event, "target", { value: target });
        return event;
    }

    it("closes the open panel and puts focus back on what opened it", () => {
        const { panel, wrapper } = mountPanel();
        const toolbarButton = document.createElement("button");
        const panelInput = document.createElement("input");
        document.body.append(toolbarButton, panelInput);
        toolbarButton.focus();
        panel.openAttributeFilters();
        vi.runAllTimers();
        panelInput.focus();

        const event = escapeFrom(panelInput);
        expect(panel.dismissSidePanel(event)).toBe(true);
        expect(event.defaultPrevented).toBe(true);
        vi.runAllTimers();
        expect(panel.isIdle.value).toBe(true);
        expect(document.activeElement).toBe(toolbarButton);

        toolbarButton.remove();
        panelInput.remove();
        wrapper.unmount();
    });

    it("closes the open panel on an Escape pressed with focus outside it", () => {
        const { panel, wrapper } = mountPanel();
        panel.openAttributeFilters();
        vi.runAllTimers();

        document.body.dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "Escape",
                bubbles: true,
                cancelable: true,
            }),
        );
        vi.runAllTimers();

        expect(panel.isIdle.value).toBe(true);
        wrapper.unmount();
    });

    it("closes a report over the panel first, and leaves the panel open", () => {
        const { panel, wrapper } = mountPanel();
        panel.openAttributeFilters();
        vi.runAllTimers();
        panel.resultPanelHost.open(REPORT_PANEL_ID, REPORT_TARGET);

        expect(panel.dismissSidePanel(escapeFrom(document.body))).toBe(true);
        vi.runAllTimers();

        expect(panel.resultPanelHost.openPanel.value).toBeNull();
        expect(panel.isAttributeFiltersOpen.value).toBe(true);
        wrapper.unmount();
    });

    it("leaves the panel open while a dialog is open over the page", () => {
        const { panel, wrapper } = mountPanel();
        panel.openAttributeFilters();
        vi.runAllTimers();
        const dialog = document.createElement("div");
        dialog.className = "p-dialog";
        document.body.append(dialog);

        expect(panel.dismissSidePanel(escapeFrom(document.body))).toBe(false);
        vi.runAllTimers();

        expect(panel.isAttributeFiltersOpen.value).toBe(true);
        dialog.remove();
        wrapper.unmount();
    });

    it("does nothing while no panel is open", () => {
        const { panel, wrapper } = mountPanel();
        const event = escapeFrom(document.body);

        expect(panel.dismissSidePanel(event)).toBe(false);
        expect(event.defaultPrevented).toBe(false);
        wrapper.unmount();
    });

    it("leaves the panel open for an Escape something inside handled", () => {
        const { panel, wrapper } = mountPanel();
        panel.openTimeFilter();
        vi.runAllTimers();
        const event = escapeFrom(document.body);
        event.preventDefault();

        expect(panel.dismissSidePanel(event)).toBe(false);
        vi.runAllTimers();
        expect(panel.isTimeFilterOpen.value).toBe(true);
        wrapper.unmount();
    });
});
