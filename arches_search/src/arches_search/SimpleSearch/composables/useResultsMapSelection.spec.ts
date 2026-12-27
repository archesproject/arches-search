import { defineComponent, h } from "vue";
import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchResourceDescriptor } from "@/arches_vue_components/components/MapComponent/api.ts";
import { provideResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";

import type { ResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";

vi.mock("@/arches_vue_components/components/MapComponent/api.ts", () => ({
    fetchResourceDescriptor: vi.fn(),
}));

const RESOURCE_ID = "resource-1";
const DESCRIPTOR = { geometries: [] } as unknown as Awaited<
    ReturnType<typeof fetchResourceDescriptor>
>;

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

describe("useResultsMapSelection loadResourceDescriptor", () => {
    beforeEach(() => {
        vi.mocked(fetchResourceDescriptor).mockReset();
    });

    it("fetches a result's location once for a hover and a click", async () => {
        vi.mocked(fetchResourceDescriptor).mockResolvedValue(DESCRIPTOR);
        const selection = mountSelection();

        const prefetch = selection.loadResourceDescriptor(RESOURCE_ID);
        const click = selection.loadResourceDescriptor(RESOURCE_ID);

        expect(click).toBe(prefetch);
        await expect(click).resolves.toBe(DESCRIPTOR);
        expect(fetchResourceDescriptor).toHaveBeenCalledTimes(1);
    });

    it("tries again after a failed fetch", async () => {
        vi.mocked(fetchResourceDescriptor)
            .mockRejectedValueOnce(new Error("offline"))
            .mockResolvedValueOnce(DESCRIPTOR);
        const selection = mountSelection();

        await expect(
            selection.loadResourceDescriptor(RESOURCE_ID),
        ).rejects.toThrow("offline");
        await expect(
            selection.loadResourceDescriptor(RESOURCE_ID),
        ).resolves.toBe(DESCRIPTOR);
        expect(fetchResourceDescriptor).toHaveBeenCalledTimes(2);
    });

    it("fetches afresh once the map has been put away", async () => {
        vi.mocked(fetchResourceDescriptor).mockResolvedValue(DESCRIPTOR);
        const selection = mountSelection();

        await selection.loadResourceDescriptor(RESOURCE_ID);
        selection.clear();
        await selection.loadResourceDescriptor(RESOURCE_ID);

        expect(fetchResourceDescriptor).toHaveBeenCalledTimes(2);
    });
});
