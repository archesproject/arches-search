import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SavedSearchPanel from "@/arches_search/SimpleSearch/components/SavedSearchPanel.vue";

import {
    getSavedSearches,
    updateSavedSearchQuery,
} from "@/arches_search/SimpleSearch/api.ts";

import type {
    SavedSearch,
    SearchDefinition,
} from "@/arches_search/SimpleSearch/types.ts";

const mocks = vi.hoisted(() => ({ addToast: vi.fn() }));

vi.mock("vue3-gettext", () => ({
    useGettext: () => ({
        $gettext: (text: string) => text,
        interpolate: (text: string, values: Record<string, string>) =>
            text.replace(/%\{(\w+)\}/g, (_, key: string) => values[key] ?? ""),
    }),
}));

vi.mock("@/arches_search/SimpleSearch/api.ts", () => ({
    createSavedSearch: vi.fn(),
    getSavedSearches: vi.fn(),
    deleteSavedSearch: vi.fn(),
    updateSavedSearchQuery: vi.fn(),
}));

vi.mock("openvue/usetoast", () => ({
    useToast: () => ({ add: mocks.addToast }),
}));

// Stand-ins for the UI library's components.
vi.mock("openvue/button", () => ({
    default: {
        name: "ButtonStub",
        props: { label: { type: String, default: "" } },
        emits: ["click"],
        template:
            "<button type='button' @click=\"$emit('click', $event)\">{{ label }}</button>",
    },
}));

vi.mock("openvue/inputtext", () => ({
    default: { name: "InputTextStub", template: "<input type='text' />" },
}));

vi.mock("openvue/select", () => ({
    default: { name: "SelectStub", template: "<select />" },
}));

vi.mock("openvue/textarea", () => ({
    default: { name: "TextareaStub", template: "<textarea />" },
}));

vi.mock("@/arches_search/SimpleSearch/components/SidePanelHeader.vue", () => ({
    default: { name: "SidePanelHeaderStub", template: "<header />" },
}));

function makeSearch(
    name: string,
    queryDefinition: Record<string, unknown>,
    createdAt: string,
): SavedSearch {
    return {
        savedsearchid: `id-${name}`,
        name,
        description: "",
        query_definition: queryDefinition,
        created_at: createdAt,
        creator: { id: 1, username: "admin" },
    };
}

const SEARCHES = [
    makeSearch("stone", { terms: [] }, "2026-09-21T17:09:50Z"),
    makeSearch(
        "Iron samples",
        { terms: [], queries: { advancedQuery: { graph_slug: "item" } } },
        "2026-12-12T09:00:00Z",
    ),
];

async function mountPanel(props: Record<string, unknown> = {}) {
    const wrapper = mount(SavedSearchPanel, {
        props: { shouldShowSaveTab: false, ...props },
    });
    await flushPromises();
    return wrapper;
}

type PanelWrapper = Awaited<ReturnType<typeof mountPanel>>;

function itemNames(wrapper: PanelWrapper): string[] {
    return wrapper.findAll(".item-name").map((name) => name.text());
}

const CURRENT_DEFINITION = {
    terms: [{ type: "term", value: "pyrite" }],
} as unknown as SearchDefinition;

function itemNamed(wrapper: PanelWrapper, name: string) {
    return wrapper
        .findAll(".saved-search-item")
        .find((item) => item.find(".item-name").text() === name)!;
}

function buttonLabelled(
    wrapper: PanelWrapper | ReturnType<PanelWrapper["find"]>,
    label: string,
) {
    return wrapper.findAll("button").find((button) => button.text() === label);
}

function taggedNames(wrapper: PanelWrapper): string[] {
    return wrapper
        .findAll(".saved-search-item")
        .filter((item) => item.find(".item-advanced-tag").exists())
        .map((item) => item.find(".item-name").text());
}

describe("SavedSearchPanel", () => {
    beforeEach(() => {
        vi.mocked(getSavedSearches).mockReset();
        vi.mocked(getSavedSearches).mockResolvedValue(SEARCHES);
        vi.mocked(updateSavedSearchQuery).mockReset();
        mocks.addToast.mockReset();
    });

    it("lists every search, newest first, without tags by default", async () => {
        const wrapper = await mountPanel();

        expect(itemNames(wrapper)).toEqual(["Iron samples", "stone"]);
        expect(taggedNames(wrapper)).toEqual([]);
    });

    it("tags the advanced searches when asked to", async () => {
        const wrapper = await mountPanel({ showsAdvancedTag: true });

        expect(itemNames(wrapper)).toEqual(["Iron samples", "stone"]);
        expect(taggedNames(wrapper)).toEqual(["Iron samples"]);
        expect(wrapper.find(".item-advanced-tag").text()).toBe("Advanced");
    });

    it("lists only the advanced searches when asked to", async () => {
        const wrapper = await mountPanel({ onlyAdvancedQueries: true });

        expect(itemNames(wrapper)).toEqual(["Iron samples"]);
    });

    it("explains an empty list in terms of advanced searches", async () => {
        vi.mocked(getSavedSearches).mockResolvedValue([SEARCHES[0]]);
        const wrapper = await mountPanel({ onlyAdvancedQueries: true });

        expect(wrapper.text()).toContain("No saved advanced searches found");
    });

    describe("Update", () => {
        it("offers Update on my searches, but not on shared ones", async () => {
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });

            expect(
                buttonLabelled(itemNamed(wrapper, "stone"), "Update"),
            ).toBeDefined();

            await buttonLabelled(wrapper, "Shared Searches")!.trigger("click");
            await flushPromises();
            expect(buttonLabelled(wrapper, "Update")).toBeUndefined();
        });

        it("does not offer Update on saved results", async () => {
            vi.mocked(getSavedSearches).mockResolvedValue([
                makeSearch("wood", { resourceids: [] }, "2026-08-02T09:00:00Z"),
            ]);
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });

            expect(buttonLabelled(wrapper, "Update")).toBeUndefined();
        });

        it("is disabled when there is no current search to save", async () => {
            const wrapper = await mountPanel({ definitionToSave: null });

            expect(
                buttonLabelled(
                    itemNamed(wrapper, "stone"),
                    "Update",
                )!.attributes(),
            ).toHaveProperty("disabled");
        });

        it("needs conditions to update in Advanced Search", async () => {
            vi.mocked(getSavedSearches).mockResolvedValue([SEARCHES[1]]);
            const emptyAdvancedDefinition = {
                terms: [],
                queries: {},
                graphSlugs: ["item"],
            } as unknown as SearchDefinition;
            const wrapper = await mountPanel({
                onlyAdvancedQueries: true,
                definitionToSave: emptyAdvancedDefinition,
            });

            expect(
                buttonLabelled(wrapper, "Update")!.attributes(),
            ).toHaveProperty("disabled");
            expect(wrapper.find(".panel-hint").text()).toContain(
                "Add conditions to the current search",
            );

            await wrapper.setProps({
                definitionToSave: {
                    ...emptyAdvancedDefinition,
                    queries: { advancedQuery: { graph_slug: "item" } },
                } as unknown as SearchDefinition,
            });
            expect(
                buttonLabelled(wrapper, "Update")!.attributes(),
            ).not.toHaveProperty("disabled");
            expect(wrapper.find(".panel-hint").exists()).toBe(false);
        });

        it("asks first, and Cancel leaves the search as it was", async () => {
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });
            const stoneItem = itemNamed(wrapper, "stone");

            await buttonLabelled(stoneItem, "Update")!.trigger("click");
            expect(stoneItem.find(".item-confirm").text()).toContain(
                "Replace the query saved in “stone” with the current search?",
            );

            await buttonLabelled(stoneItem, "Cancel")!.trigger("click");
            expect(stoneItem.find(".item-confirm").exists()).toBe(false);
            expect(updateSavedSearchQuery).not.toHaveBeenCalled();
        });

        it("replaces the saved query with the current search once confirmed", async () => {
            vi.mocked(updateSavedSearchQuery).mockResolvedValue({
                ...SEARCHES[0],
                query_definition: CURRENT_DEFINITION as unknown as Record<
                    string,
                    unknown
                >,
            });
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });
            const stoneItem = itemNamed(wrapper, "stone");

            await buttonLabelled(stoneItem, "Update")!.trigger("click");
            await buttonLabelled(
                stoneItem.find(".item-confirm"),
                "Update",
            )!.trigger("click");
            await flushPromises();

            expect(updateSavedSearchQuery).toHaveBeenCalledWith(
                "id-stone",
                CURRENT_DEFINITION,
            );
            expect(stoneItem.find(".item-confirm").exists()).toBe(false);
            expect(mocks.addToast).toHaveBeenCalledWith(
                expect.objectContaining({
                    severity: "success",
                    summary: "Search updated",
                    detail: "“stone” now uses the current search.",
                }),
            );
        });

        it("keeps the confirmation open and shows an error when it fails", async () => {
            vi.mocked(updateSavedSearchQuery).mockRejectedValue(
                new Error("Forbidden"),
            );
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });
            const stoneItem = itemNamed(wrapper, "stone");

            await buttonLabelled(stoneItem, "Update")!.trigger("click");
            await buttonLabelled(
                stoneItem.find(".item-confirm"),
                "Update",
            )!.trigger("click");
            await flushPromises();

            expect(stoneItem.find(".item-confirm").exists()).toBe(true);
            expect(mocks.addToast).toHaveBeenCalledWith(
                expect.objectContaining({
                    severity: "error",
                    summary: "Failed to update search",
                    detail: "Forbidden",
                }),
            );
        });
    });
});
