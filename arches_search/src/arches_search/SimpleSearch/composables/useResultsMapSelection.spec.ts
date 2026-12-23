import { defineComponent, h } from "vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import { provideResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";

import type { ResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";

const RESOURCE_ID = "resource-1";

function mountSelection(): ResultsMapSelection {
    let selection: ResultsMapSelection | null = null;
    mount(
        defineComponent({
            setup() {
                selection = provideResultsMapSelection({ openMap: vi.fn() });
                return () => h("div");
            },
        }),
    );
    if (!selection) {
        throw new Error("Results map selection was not provided");
    }
    return selection;
}

describe("useResultsMapSelection clear", () => {
    it("drops the selection, the pin and any pending focus", () => {
        const selection = mountSelection();
        selection.showOnMap(RESOURCE_ID);
        selection.pinnedResourceId.value = RESOURCE_ID;

        selection.clear();

        expect(selection.selectedResourceId.value).toBeNull();
        expect(selection.pinnedResourceId.value).toBeNull();
        expect(selection.focusRequest.value).toBeNull();
    });
});
