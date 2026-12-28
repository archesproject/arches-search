import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SavedSearchPanel from "@/arches_search/SimpleSearch/components/SavedSearchPanel.vue";

import {
    createSavedSearch,
    getSavedSearches,
    updateSavedSearch,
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
    updateSavedSearch: vi.fn(),
}));

vi.mock("openvue/usetoast", () => ({
    useToast: () => ({ add: mocks.addToast }),
}));

// Stand-ins for the UI library's components.
vi.mock("openvue/button", () => ({
    default: {
        name: "ButtonStub",
        props: {
            label: { type: String, default: "" },
            type: { type: String, default: "button" },
        },
        emits: ["click"],
        template:
            "<button :type='type' @click=\"$emit('click', $event)\">{{ label }}</button>",
    },
}));

vi.mock("openvue/inputtext", () => ({
    default: {
        name: "InputTextStub",
        props: { modelValue: { type: String, default: "" } },
        emits: ["update:modelValue"],
        template:
            "<input type='text' :value='modelValue' @input=\"$emit('update:modelValue', $event.target.value)\" />",
    },
}));

vi.mock("openvue/checkbox", () => ({
    default: {
        name: "CheckboxStub",
        props: {
            modelValue: { type: Boolean, default: false },
            inputId: { type: String, default: "" },
            disabled: { type: Boolean, default: false },
        },
        emits: ["update:modelValue"],
        template:
            "<input type='checkbox' :id='inputId' :checked='modelValue' :disabled='disabled' @change=\"$emit('update:modelValue', $event.target.checked)\" />",
    },
}));

vi.mock("openvue/select", () => ({
    default: { name: "SelectStub", template: "<select />" },
}));

vi.mock("openvue/textarea", () => ({
    default: {
        name: "TextareaStub",
        props: { modelValue: { type: String, default: "" } },
        emits: ["update:modelValue"],
        template:
            "<textarea :value='modelValue' @input=\"$emit('update:modelValue', $event.target.value)\" />",
    },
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

async function mountPanel({
    attachTo,
    ...props
}: Record<string, unknown> & { attachTo?: HTMLElement } = {}) {
    const wrapper = mount(SavedSearchPanel, {
        props: { shouldShowSaveTab: false, ...props },
        attachTo,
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
        vi.mocked(updateSavedSearch).mockReset();
        mocks.addToast.mockReset();
    });

    it("lists every search, newest first, without tags by default", async () => {
        const wrapper = await mountPanel();

        expect(itemNames(wrapper)).toEqual(["Iron samples", "stone"]);
        expect(taggedNames(wrapper)).toEqual([]);
    });

    it("opens on Save this search when it is shown", async () => {
        const wrapper = await mountPanel({
            shouldShowSaveTab: true,
            definitionToSave: CURRENT_DEFINITION,
        });

        expect(wrapper.find(".panel-tab[aria-selected='true']").text()).toBe(
            "Save this search",
        );
    });

    describe("Focus", () => {
        function nameInput(): HTMLElement | null {
            return document.getElementById("save-search-name");
        }

        it("puts the cursor in the search name box when the save form opens", async () => {
            const wrapper = await mountPanel({
                shouldShowSaveTab: true,
                definitionToSave: CURRENT_DEFINITION,
                attachTo: document.body,
            });

            try {
                expect(nameInput()).not.toBeNull();
                expect(document.activeElement).toBe(nameInput());
            } finally {
                wrapper.unmount();
            }
        });

        it("puts the cursor in the search name box when its tab is chosen", async () => {
            const wrapper = await mountPanel({
                shouldShowSaveTab: true,
                definitionToSave: CURRENT_DEFINITION,
                initialTab: "mine",
                attachTo: document.body,
            });
            try {
                expect(nameInput()).toBeNull();

                await wrapper.findAll(".panel-tab")[0].trigger("click");
                await flushPromises();

                expect(document.activeElement).toBe(nameInput());
            } finally {
                wrapper.unmount();
            }
        });
    });

    it("opens on the tab it is given", async () => {
        const wrapper = await mountPanel({
            shouldShowSaveTab: true,
            definitionToSave: CURRENT_DEFINITION,
            initialTab: "mine",
        });

        expect(wrapper.find(".panel-tab[aria-selected='true']").text()).toBe(
            "Saved Searches",
        );
        expect(itemNames(wrapper)).toEqual(["Iron samples", "stone"]);
    });

    it("runs a saved search with its name and description", async () => {
        vi.mocked(getSavedSearches).mockResolvedValue([
            { ...SEARCHES[0], description: "Rock chips" },
        ]);
        const wrapper = await mountPanel();

        await itemNamed(wrapper, "stone")
            .findAll("button")
            .find((button) => button.text() === "Run query")!
            .trigger("click");

        expect(wrapper.emitted("run-query")).toEqual([
            [{ terms: [] }, "stone", "Rock chips"],
        ]);
    });

    it("reports the name and search it saved", async () => {
        vi.mocked(createSavedSearch).mockResolvedValue(undefined as never);
        const wrapper = await mountPanel({
            shouldShowSaveTab: true,
            definitionToSave: CURRENT_DEFINITION,
        });

        await wrapper.find(".save-form-input").setValue("  Pyrite  ");
        await wrapper.find("textarea").setValue("  Cubic crystals  ");
        await wrapper.find(".save-btn").trigger("click");
        await flushPromises();

        expect(createSavedSearch).toHaveBeenCalledWith(
            "Pyrite",
            "Cubic crystals",
            CURRENT_DEFINITION,
        );
        expect(wrapper.emitted("search-saved")).toEqual([
            [
                {
                    name: "Pyrite",
                    description: "Cubic crystals",
                    definition: CURRENT_DEFINITION,
                },
            ],
        ]);
    });

    it("reports nothing when saving fails", async () => {
        vi.mocked(createSavedSearch).mockRejectedValue(new Error("No"));
        const wrapper = await mountPanel({
            shouldShowSaveTab: true,
            definitionToSave: CURRENT_DEFINITION,
        });

        await wrapper.find(".save-form-input").setValue("Pyrite");
        await wrapper.find(".save-btn").trigger("click");
        await flushPromises();

        expect(wrapper.emitted("search-saved")).toBeUndefined();
    });

    it("is titled Save Search unless given a title", async () => {
        const wrapper = await mountPanel();
        const titled = await mountPanel({ title: "Search Library" });

        const headerTitle = (panel: PanelWrapper) =>
            panel
                .findComponent({ name: "SidePanelHeaderStub" })
                .attributes("title");

        expect(headerTitle(wrapper)).toBe("Save Search");
        expect(headerTitle(titled)).toBe("Search Library");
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

    describe("Edit", () => {
        async function openEditor(
            wrapper: PanelWrapper,
            name: string,
        ): Promise<ReturnType<PanelWrapper["find"]>> {
            const item = itemNamed(wrapper, name);
            await buttonLabelled(item, "Edit")!.trigger("click");
            return item;
        }

        it("offers Edit on my searches, but not on shared ones", async () => {
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });

            expect(
                buttonLabelled(itemNamed(wrapper, "stone"), "Edit"),
            ).toBeDefined();
            expect(buttonLabelled(wrapper, "Update")).toBeUndefined();

            await buttonLabelled(wrapper, "Shared Searches")!.trigger("click");
            await flushPromises();
            expect(buttonLabelled(wrapper, "Edit")).toBeUndefined();
        });

        it("opens a form filled with the name and description", async () => {
            vi.mocked(getSavedSearches).mockResolvedValue([
                { ...SEARCHES[0], description: "Rock chips" },
            ]);
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });

            const item = await openEditor(wrapper, "stone");

            expect(
                (
                    item.find(".item-edit input[type=text]")
                        .element as HTMLInputElement
                ).value,
            ).toBe("stone");
            expect(
                (
                    item.find(".item-edit textarea")
                        .element as HTMLTextAreaElement
                ).value,
            ).toBe("Rock chips");
            expect(
                (
                    item.find(".item-edit input[type=checkbox]")
                        .element as HTMLInputElement
                ).checked,
            ).toBe(false);
            expect(item.find(".item-actions").exists()).toBe(false);
        });

        it("keeps Save disabled until something changes, and while the name is blank", async () => {
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });
            const item = await openEditor(wrapper, "stone");
            const saveButton = () => buttonLabelled(item, "Save")!;

            expect(saveButton().attributes()).toHaveProperty("disabled");

            await item.find(".item-edit textarea").setValue("Notes");
            expect(saveButton().attributes()).not.toHaveProperty("disabled");

            await item.find(".item-edit input[type=text]").setValue("   ");
            expect(saveButton().attributes()).toHaveProperty("disabled");
        });

        it("saves only the name and description when the query is not replaced", async () => {
            vi.mocked(updateSavedSearch).mockResolvedValue({
                ...SEARCHES[0],
                name: "Stone tools",
                description: "Flint",
            });
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });
            const item = await openEditor(wrapper, "stone");

            await item
                .find(".item-edit input[type=text]")
                .setValue(" Stone tools ");
            await item.find(".item-edit textarea").setValue("Flint");
            await item.find(".item-edit").trigger("submit");
            await flushPromises();

            expect(updateSavedSearch).toHaveBeenCalledWith("id-stone", {
                name: "Stone tools",
                description: "Flint",
            });
            expect(itemNames(wrapper)).toContain("Stone tools");
            expect(wrapper.find(".item-edit").exists()).toBe(false);
            expect(mocks.addToast).toHaveBeenCalledWith(
                expect.objectContaining({
                    severity: "success",
                    summary: "Saved search updated",
                    detail: "“Stone tools” was saved.",
                }),
            );
        });

        it("replaces the saved query with the current search when asked to", async () => {
            vi.mocked(updateSavedSearch).mockResolvedValue(SEARCHES[0]);
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });
            const item = await openEditor(wrapper, "stone");

            await item.find(".item-edit input[type=checkbox]").setValue(true);
            await item.find(".item-edit").trigger("submit");
            await flushPromises();

            expect(updateSavedSearch).toHaveBeenCalledWith("id-stone", {
                query_definition: CURRENT_DEFINITION,
            });
        });

        it("does not offer to replace the query of saved results", async () => {
            vi.mocked(getSavedSearches).mockResolvedValue([
                makeSearch("wood", { resourceids: [] }, "2026-08-02T09:00:00Z"),
            ]);
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });

            const item = await openEditor(wrapper, "wood");

            expect(item.find(".item-edit").exists()).toBe(true);
            expect(item.find(".item-edit input[type=checkbox]").exists()).toBe(
                false,
            );
        });

        it("needs conditions to replace the query in Advanced Search", async () => {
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
            const item = await openEditor(wrapper, "Iron samples");

            expect(
                item.find(".item-edit input[type=checkbox]").attributes(),
            ).toHaveProperty("disabled");
            expect(item.find(".item-edit-hint").text()).toContain(
                "Add conditions to the current search",
            );

            await wrapper.setProps({
                definitionToSave: {
                    ...emptyAdvancedDefinition,
                    queries: { advancedQuery: { graph_slug: "item" } },
                } as unknown as SearchDefinition,
            });
            expect(
                item.find(".item-edit input[type=checkbox]").attributes(),
            ).not.toHaveProperty("disabled");
            expect(item.find(".item-edit-hint").exists()).toBe(false);
        });

        it("Cancel closes the form without saving", async () => {
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });
            const item = await openEditor(wrapper, "stone");

            await item.find(".item-edit input[type=text]").setValue("Changed");
            await buttonLabelled(item, "Cancel")!.trigger("click");

            expect(item.find(".item-edit").exists()).toBe(false);
            expect(itemNames(wrapper)).toContain("stone");
            expect(updateSavedSearch).not.toHaveBeenCalled();
        });

        it("Escape closes the form without saving", async () => {
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });
            const item = await openEditor(wrapper, "stone");

            await item.find(".item-edit").trigger("keydown", { key: "Escape" });

            expect(item.find(".item-edit").exists()).toBe(false);
            expect(updateSavedSearch).not.toHaveBeenCalled();
        });

        it("keeps the form open and shows an error when saving fails", async () => {
            vi.mocked(updateSavedSearch).mockRejectedValue(
                new Error("Forbidden"),
            );
            const wrapper = await mountPanel({
                definitionToSave: CURRENT_DEFINITION,
            });
            const item = await openEditor(wrapper, "stone");

            await item.find(".item-edit textarea").setValue("Notes");
            await item.find(".item-edit").trigger("submit");
            await flushPromises();

            expect(item.find(".item-edit").exists()).toBe(true);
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
