import { defineComponent, h, inject, nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import { provideResultPanelHost } from "@/arches_search/ResultPanels/composables/useResultPanelHost.ts";
import {
    REPORT_PANEL_ID,
    RESULT_PANELS_KEY,
} from "@/arches_search/ResultPanels/result-panels.ts";

import type { ResultPanelHost } from "@/arches_search/ResultPanels/composables/useResultPanelHost.ts";
import type {
    ResultPanels,
    ResultPanelTarget,
} from "@/arches_search/ResultPanels/result-panels.ts";
import type { ResultPanelDefinition } from "@/arches_search/ResultPanels/types.ts";

const RESULT_SET_PANEL_ID = "result-set-summary";

const REPORT_PANEL: ResultPanelDefinition = {
    id: REPORT_PANEL_ID,
    component: { render: () => null },
    minSidePanelSize: 50,
};
const RESULT_SET_PANEL: ResultPanelDefinition = {
    id: RESULT_SET_PANEL_ID,
    component: { render: () => null },
    minSidePanelSize: 30,
};

const TARGET: ResultPanelTarget = {
    resourceInstanceId: "resource-1",
    graphSlug: "physical_thing",
    displayName: "Iron Pyrite",
};

function mountHost(hooks: Parameters<typeof provideResultPanelHost>[1] = {}): {
    host: ResultPanelHost;
    injected: ResultPanels | null;
} {
    let host: ResultPanelHost | null = null;
    let injected: ResultPanels | null = null;
    const Child = defineComponent({
        setup() {
            injected = inject(RESULT_PANELS_KEY, null);
            return () => null;
        },
    });
    mount(
        defineComponent({
            setup() {
                host = provideResultPanelHost(
                    [REPORT_PANEL, RESULT_SET_PANEL],
                    hooks,
                );
                return () => h(Child);
            },
        }),
    );
    return { host: host!, injected };
}

describe("provideResultPanelHost", () => {
    it("provides itself to the page's descendants", () => {
        const { host, injected } = mountHost();
        expect(injected).toBe(host);
    });

    it("knows only the panels it was given", () => {
        const { host } = mountHost();
        expect(host.hasPanel(REPORT_PANEL_ID)).toBe(true);
        expect(host.hasPanel("unknown")).toBe(false);
    });

    it("opens a panel for a result and reports it to the page", () => {
        const onOpen = vi.fn();
        const { host } = mountHost({ onOpen });
        host.open(REPORT_PANEL_ID, TARGET);
        expect(host.openPanel.value).toEqual({
            panelId: REPORT_PANEL_ID,
            target: TARGET,
        });
        expect(host.activeDefinition.value).toBe(REPORT_PANEL);
        expect(onOpen).toHaveBeenCalledWith(REPORT_PANEL);
    });

    it("opens a panel about the whole result set without a target", () => {
        const { host } = mountHost();
        host.open(RESULT_SET_PANEL_ID);
        expect(host.openPanel.value).toEqual({
            panelId: RESULT_SET_PANEL_ID,
            target: null,
        });
    });

    it("ignores a panel it does not know", () => {
        const onOpen = vi.fn();
        const { host } = mountHost({ onOpen });
        host.open("unknown", TARGET);
        expect(host.openPanel.value).toBeNull();
        expect(onOpen).not.toHaveBeenCalled();
    });

    it("closes once, reporting it to the page", () => {
        const onClose = vi.fn();
        const { host } = mountHost({ onClose });
        host.close();
        expect(onClose).not.toHaveBeenCalled();

        host.open(REPORT_PANEL_ID, TARGET);
        host.close();
        host.close();
        expect(host.openPanel.value).toBeNull();
        expect(host.activeDefinition.value).toBeNull();
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("puts focus back where it was on dismissing", async () => {
        const opener = document.createElement("button");
        document.body.appendChild(opener);
        opener.focus();

        const { host } = mountHost();
        host.open(REPORT_PANEL_ID, TARGET);
        opener.blur();
        // Switching to another result keeps the first opener
        host.open(REPORT_PANEL_ID, { ...TARGET, resourceInstanceId: "r2" });
        host.dismiss();
        await nextTick();

        expect(host.openPanel.value).toBeNull();
        expect(document.activeElement).toBe(opener);
        opener.remove();
    });
});
