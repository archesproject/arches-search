import { ref } from "vue";
import { describe, expect, it } from "vitest";

import {
    isPanelOpenFor,
    REPORT_PANEL_ID,
} from "@/arches_search/ResultPanels/result-panels.ts";

import type {
    OpenResultPanel,
    ResultPanels,
} from "@/arches_search/ResultPanels/result-panels.ts";

const RESOURCE_ID = "resource-1";
const RESULT_SET_PANEL_ID = "result-set-summary";

function resultPanelsWith(openPanel: OpenResultPanel | null): ResultPanels {
    return {
        openPanel: ref(openPanel),
        hasPanel: (): boolean => true,
        open: (): void => undefined,
        close: (): void => undefined,
    };
}

const REPORT_FOR_RESOURCE: OpenResultPanel = {
    panelId: REPORT_PANEL_ID,
    target: {
        resourceInstanceId: RESOURCE_ID,
        graphSlug: "physical_thing",
        displayName: "Iron Pyrite",
    },
};

describe("isPanelOpenFor", () => {
    it("is false without a panel host", () => {
        expect(isPanelOpenFor(null, RESOURCE_ID)).toBe(false);
    });

    it("is false while no panel is open", () => {
        expect(isPanelOpenFor(resultPanelsWith(null), RESOURCE_ID)).toBe(false);
    });

    it("is true for the resource the open panel is about", () => {
        const resultPanels = resultPanelsWith(REPORT_FOR_RESOURCE);
        expect(isPanelOpenFor(resultPanels, RESOURCE_ID)).toBe(true);
        expect(isPanelOpenFor(resultPanels, RESOURCE_ID, REPORT_PANEL_ID)).toBe(
            true,
        );
    });

    it("is false for another resource or another panel", () => {
        const resultPanels = resultPanelsWith(REPORT_FOR_RESOURCE);
        expect(isPanelOpenFor(resultPanels, "resource-2")).toBe(false);
        expect(
            isPanelOpenFor(resultPanels, RESOURCE_ID, RESULT_SET_PANEL_ID),
        ).toBe(false);
    });

    it("is false for a panel about the whole result set", () => {
        const resultPanels = resultPanelsWith({
            panelId: RESULT_SET_PANEL_ID,
            target: null,
        });
        expect(isPanelOpenFor(resultPanels, RESOURCE_ID)).toBe(false);
    });
});
