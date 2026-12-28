import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import OpenVue from "openvue/config";

import SavedSearchesTab from "@/arches_search/SearchLanding/components/SavedSearchesTab.vue";

import {
    deleteSavedSearch,
    getSavedSearches,
} from "@/arches_search/SimpleSearch/api.ts";

import type { SavedSearch } from "@/arches_search/SimpleSearch/types.ts";

const mocks = vi.hoisted(() => ({
    routerPush: vi.fn(),
    setPendingSearch: vi.fn(),
    addToast: vi.fn(),
}));

function fillPlaceholders(
    text: string,
    values: Record<string, string> = {},
): string {
    return text.replace(/%\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

vi.mock("vue3-gettext", () => ({
    useGettext: () => ({
        $gettext: (text: string) => text,
        $ngettext: (
            singular: string,
            plural: string,
            count: number,
            values: Record<string, string>,
        ) => fillPlaceholders(count === 1 ? singular : plural, values),
        interpolate: fillPlaceholders,
    }),
}));

// routes.ts builds paths from the Arches URL globals, which tests don't have.
vi.mock("@/arches_search/routes.ts", () => ({
    routeNames: { simpleSearch: "simple-search" },
}));

vi.mock("vue-router", () => ({
    useRouter: () => ({ push: mocks.routerPush }),
}));

vi.mock("@/arches_search/stores/usePendingSearchStore.ts", () => ({
    usePendingSearchStore: () => ({ set: mocks.setPendingSearch }),
}));

vi.mock("@/arches_search/SimpleSearch/api.ts", () => ({
    getSavedSearches: vi.fn(),
    deleteSavedSearch: vi.fn(),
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
    default: {
        name: "InputTextStub",
        props: { modelValue: { type: String, default: "" } },
        emits: ["update:modelValue"],
        template:
            "<input type='text' :value='modelValue' @input=\"$emit('update:modelValue', $event.target.value)\" />",
    },
}));

vi.mock("openvue/select", () => ({
    default: {
        name: "SelectStub",
        props: {
            modelValue: { type: String, default: "" },
            options: { type: Array, default: () => [] },
        },
        emits: ["update:modelValue"],
        template:
            "<select :value='modelValue' @change=\"$emit('update:modelValue', $event.target.value)\"><option v-for='option in options' :key='option.value' :value='option.value'>{{ option.label }}</option></select>",
    },
}));

vi.mock("openvue/iconfield", () => ({
    default: { name: "IconFieldStub", template: "<div><slot /></div>" },
}));

vi.mock("openvue/inputicon", () => ({
    default: { name: "InputIconStub", template: "<i />" },
}));

vi.mock("openvue/skeleton", () => ({
    default: { name: "SkeletonStub", template: "<span class='skeleton' />" },
}));

// The popup menu renders its items inline so a test can pick one.
vi.mock("openvue/menu", () => ({
    default: {
        name: "MenuStub",
        props: { model: { type: Array, default: () => [] } },
        methods: { toggle: () => undefined },
        template:
            "<div class='menu-stub'><button v-for='item in model' :key='item.label' type='button' class='menu-stub-item' @click='item.command()'>{{ item.label }}</button></div>",
    },
}));

function makeSearch(
    name: string,
    overrides: Partial<SavedSearch> = {},
): SavedSearch {
    return {
        savedsearchid: `id-${name}`,
        name,
        description: "",
        query_definition: { groups: [] },
        created_at: "2026-09-21T17:09:50Z",
        creator: { id: 1, username: "admin" },
        ...overrides,
    };
}

// Listed newest first, which is the default sort
const MINE = [
    makeSearch("stone", {
        description: "Rock chips",
        created_at: "2026-11-04T09:00:00Z",
    }),
    makeSearch("artificial_stone", { created_at: "2026-10-12T09:00:00Z" }),
    makeSearch("glass", { created_at: "2026-09-21T17:09:50Z" }),
    makeSearch("wood", {
        query_definition: { resourceids: [] },
        created_at: "2026-08-02T09:00:00Z",
    }),
];
const SHARED = [
    makeSearch("Pigments with lead", {
        creator: { id: 2, username: "curator" },
    }),
];

// Numbered so newest first is also counting order: search-01 is the newest.
function makeNumberedSearches(count: number): SavedSearch[] {
    return Array.from({ length: count }, (_, index) => {
        const number = String(index + 1).padStart(2, "0");
        return makeSearch(`search-${number}`, {
            description: index % 2 === 1 ? "even" : "",
            created_at: new Date(Date.UTC(2026, 10, 30 - index)).toISOString(),
        });
    });
}

function respondWith(mine: SavedSearch[], shared: SavedSearch[]): void {
    vi.mocked(getSavedSearches).mockImplementation(async (scope) =>
        scope === "shared" ? shared : mine,
    );
}

async function mountTab() {
    const wrapper = mount(SavedSearchesTab, {
        global: { plugins: [OpenVue] },
    });
    await flushPromises();
    return wrapper;
}

type TabWrapper = Awaited<ReturnType<typeof mountTab>>;

function cardNames(wrapper: TabWrapper): string[] {
    return wrapper
        .findAll(".saved-search-card-name")
        .map((name) => name.text());
}

function scopeTab(wrapper: TabWrapper, label: string) {
    return wrapper
        .findAll(".saved-searches-scope-option")
        .find((tab) => tab.text().includes(label))!;
}

function pageButtons(wrapper: TabWrapper) {
    return wrapper.findAll(".saved-searches-paginator .p-paginator-page");
}

function pageButton(wrapper: TabWrapper, page: number) {
    return pageButtons(wrapper).find(
        (button) => button.text() === String(page),
    )!;
}

function summaryText(wrapper: TabWrapper): string {
    return wrapper.find(".saved-searches-summary").text();
}

function buttonLabelled(
    wrapper: TabWrapper | ReturnType<TabWrapper["find"]>,
    label: string,
) {
    return wrapper.findAll("button").find((button) => button.text() === label)!;
}

describe("SavedSearchesTab", () => {
    beforeEach(() => {
        vi.mocked(getSavedSearches).mockReset();
        vi.mocked(deleteSavedSearch).mockReset();
        mocks.routerPush.mockReset();
        mocks.setPendingSearch.mockReset();
        mocks.addToast.mockReset();
        respondWith(MINE, SHARED);
    });

    it("shows placeholders while loading", () => {
        vi.mocked(getSavedSearches).mockReturnValue(new Promise(() => {}));
        const wrapper = mount(SavedSearchesTab);

        expect(wrapper.findAll(".saved-search-placeholder")).toHaveLength(8);
    });

    it("shows my searches as cards, newest first, with counts for both lists", async () => {
        const wrapper = await mountTab();

        expect(cardNames(wrapper)).toEqual([
            "stone",
            "artificial_stone",
            "glass",
            "wood",
        ]);
        expect(scopeTab(wrapper, "My searches").text()).toContain("4");
        expect(scopeTab(wrapper, "Shared with me").text()).toContain("1");
        expect(wrapper.find(".saved-searches-summary").text()).toBe(
            "4 searches",
        );
    });

    it("re-sorts when the sort changes", async () => {
        const wrapper = await mountTab();

        await wrapper.find("select").setValue("aToZ");
        expect(cardNames(wrapper)).toEqual([
            "artificial_stone",
            "glass",
            "stone",
            "wood",
        ]);

        await wrapper.find("select").setValue("zToA");
        expect(cardNames(wrapper)[0]).toBe("wood");
    });

    it("filters by name or description and highlights the matches", async () => {
        const wrapper = await mountTab();

        await wrapper.find("input").setValue("STONE");

        expect(cardNames(wrapper)).toEqual(["stone", "artificial_stone"]);
        expect(wrapper.find(".saved-searches-summary").text()).toBe(
            "2 of 4 searches match",
        );
        expect(wrapper.findAll("mark").map((mark) => mark.text())).toEqual([
            "stone",
            "stone",
        ]);

        await wrapper.find("input").setValue("chips");
        expect(cardNames(wrapper)).toEqual(["stone"]);
    });

    it("offers Clear filter when nothing matches", async () => {
        const wrapper = await mountTab();
        await wrapper.find("input").setValue("marble");

        expect(wrapper.find(".saved-searches-empty").text()).toContain(
            "No saved searches match “marble”",
        );

        await buttonLabelled(
            wrapper.find(".saved-searches-empty"),
            "Clear filter",
        ).trigger("click");

        expect(cardNames(wrapper)).toHaveLength(4);
    });

    it("shows shared searches with their owner and no actions menu", async () => {
        const wrapper = await mountTab();

        await scopeTab(wrapper, "Shared with me").trigger("click");

        expect(cardNames(wrapper)).toEqual(["Pigments with lead"]);
        expect(wrapper.find(".saved-search-card-owner").text()).toContain(
            "curator",
        );
        expect(wrapper.find(".menu-stub").exists()).toBe(false);
    });

    it("explains an empty list for each scope", async () => {
        respondWith([], []);
        const wrapper = await mountTab();

        expect(wrapper.find(".saved-searches-empty").text()).toContain(
            "You haven't saved any searches yet",
        );
        expect(wrapper.find(".saved-searches-summary").text()).toBe("");

        await scopeTab(wrapper, "Shared with me").trigger("click");
        expect(wrapper.find(".saved-searches-empty").text()).toContain(
            "Nothing has been shared with you yet",
        );
    });

    it("says when saved searches can't be loaded", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.mocked(getSavedSearches).mockRejectedValue(new Error("offline"));
        const wrapper = await mountTab();

        expect(wrapper.find(".saved-searches-empty").text()).toContain(
            "Saved searches are unavailable",
        );
    });

    it("runs a dynamic query when its card is clicked", async () => {
        const wrapper = await mountTab();

        await wrapper.find(".saved-search-card-run-target").trigger("click");

        expect(mocks.setPendingSearch).toHaveBeenCalledWith({
            searchDefinition: { groups: [] },
            searchName: "stone",
            searchDescription: "Rock chips",
        });
        expect(mocks.routerPush).toHaveBeenCalledWith({
            name: "simple-search",
        });
    });

    it("does not offer to run saved results", async () => {
        const wrapper = await mountTab();
        const woodCard = wrapper.findAll(".saved-search-card").at(3)!;

        expect(woodCard.find(".saved-search-card-run-target").exists()).toBe(
            false,
        );
        expect(woodCard.text()).toContain("Not available yet");
        expect(woodCard.findAll(".menu-stub-item")).toHaveLength(1);
    });

    it("deletes one of my searches after it is confirmed", async () => {
        vi.mocked(deleteSavedSearch).mockResolvedValue();
        const wrapper = await mountTab();
        const glassCard = wrapper.findAll(".saved-search-card").at(2)!;

        await buttonLabelled(glassCard, "Delete").trigger("click");
        expect(deleteSavedSearch).not.toHaveBeenCalled();
        expect(glassCard.find(".saved-search-card-confirm").text()).toContain(
            "Delete “glass”?",
        );

        await buttonLabelled(
            glassCard.find(".saved-search-card-confirm"),
            "Delete",
        ).trigger("click");
        await flushPromises();

        expect(deleteSavedSearch).toHaveBeenCalledWith("id-glass");
        expect(cardNames(wrapper)).not.toContain("glass");
        expect(scopeTab(wrapper, "My searches").text()).toContain("3");
    });

    it("keeps the search and shows an error when deleting fails", async () => {
        vi.mocked(deleteSavedSearch).mockRejectedValue(new Error("Forbidden"));
        const wrapper = await mountTab();
        const glassCard = wrapper.findAll(".saved-search-card").at(2)!;

        await buttonLabelled(glassCard, "Delete").trigger("click");
        await buttonLabelled(
            glassCard.find(".saved-search-card-confirm"),
            "Delete",
        ).trigger("click");
        await flushPromises();

        expect(cardNames(wrapper)).toContain("glass");
        expect(mocks.addToast).toHaveBeenCalledWith(
            expect.objectContaining({
                severity: "error",
                detail: "Forbidden",
            }),
        );
    });

    it("cancelling the confirmation keeps the search", async () => {
        const wrapper = await mountTab();
        const glassCard = wrapper.findAll(".saved-search-card").at(2)!;

        await buttonLabelled(glassCard, "Delete").trigger("click");
        await buttonLabelled(glassCard, "Cancel").trigger("click");

        expect(glassCard.find(".saved-search-card-confirm").exists()).toBe(
            false,
        );
        expect(deleteSavedSearch).not.toHaveBeenCalled();
    });
    describe("paging", () => {
        const scrollIntoView = vi.fn();

        beforeEach(() => {
            scrollIntoView.mockReset();
            Element.prototype.scrollIntoView = scrollIntoView;
            respondWith(makeNumberedSearches(30), SHARED);
        });

        it("shows 12 searches a page and pages through the rest", async () => {
            const wrapper = await mountTab();

            expect(cardNames(wrapper)).toHaveLength(12);
            expect(cardNames(wrapper)[0]).toBe("search-01");
            expect(summaryText(wrapper)).toBe("Showing 1–12 of 30 searches");
            expect(pageButtons(wrapper)).toHaveLength(3);

            await pageButton(wrapper, 3).trigger("click");

            expect(cardNames(wrapper)).toEqual([
                "search-25",
                "search-26",
                "search-27",
                "search-28",
                "search-29",
                "search-30",
            ]);
            expect(summaryText(wrapper)).toBe("Showing 25–30 of 30 searches");
            expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
        });

        it("has no page controls when every search fits on one page", async () => {
            respondWith(makeNumberedSearches(12), SHARED);
            const wrapper = await mountTab();

            expect(cardNames(wrapper)).toHaveLength(12);
            expect(wrapper.find(".saved-searches-paginator").exists()).toBe(
                false,
            );
            expect(summaryText(wrapper)).toBe("12 searches");
        });

        it("pages the filtered searches and says how many there are in all", async () => {
            const wrapper = await mountTab();

            await wrapper.find("input").setValue("even");

            expect(cardNames(wrapper)).toHaveLength(12);
            expect(cardNames(wrapper)[0]).toBe("search-02");
            expect(summaryText(wrapper)).toBe(
                "Showing 1–12 of 15 matching searches (30 in all)",
            );
            expect(pageButtons(wrapper)).toHaveLength(2);
        });

        it("goes back to the first page when a filter leaves fewer searches than the page started at", async () => {
            const wrapper = await mountTab();

            await pageButton(wrapper, 3).trigger("click");
            await wrapper.find("input").setValue("even");

            expect(cardNames(wrapper)[0]).toBe("search-02");
            expect(summaryText(wrapper)).toBe(
                "Showing 1–12 of 15 matching searches (30 in all)",
            );
        });

        it("goes back to the first page when the filter, sort or scope changes", async () => {
            const wrapper = await mountTab();

            await pageButton(wrapper, 2).trigger("click");
            await wrapper.find("select").setValue("oldest");
            expect(cardNames(wrapper)[0]).toBe("search-30");

            await pageButton(wrapper, 2).trigger("click");
            await wrapper.find("input").setValue("search");
            expect(cardNames(wrapper)[0]).toBe("search-30");

            await pageButton(wrapper, 2).trigger("click");
            await scopeTab(wrapper, "Shared with me").trigger("click");
            await scopeTab(wrapper, "My searches").trigger("click");
            expect(summaryText(wrapper)).toContain("Showing 1–12");
        });

        it("moves back a page when the last search on the last page is deleted", async () => {
            vi.mocked(deleteSavedSearch).mockResolvedValue();
            respondWith(makeNumberedSearches(13), SHARED);
            const wrapper = await mountTab();

            await pageButton(wrapper, 2).trigger("click");
            expect(cardNames(wrapper)).toEqual(["search-13"]);

            const lastCard = wrapper.find(".saved-search-card");
            await buttonLabelled(lastCard, "Delete").trigger("click");
            await buttonLabelled(
                lastCard.find(".saved-search-card-confirm"),
                "Delete",
            ).trigger("click");
            await flushPromises();

            expect(cardNames(wrapper)).toHaveLength(12);
            expect(cardNames(wrapper)[0]).toBe("search-01");
            expect(wrapper.find(".saved-searches-paginator").exists()).toBe(
                false,
            );
            expect(summaryText(wrapper)).toBe("12 searches");
        });
    });

    describe("in Advanced Search", () => {
        const ADVANCED_DEFINITION = {
            terms: [],
            queries: { advancedQuery: { graph_slug: "item" } },
        };

        beforeEach(() => {
            respondWith(
                [
                    ...MINE,
                    makeSearch("Iron samples", {
                        query_definition: ADVANCED_DEFINITION,
                    }),
                ],
                SHARED,
            );
        });

        it("shows only searches with an advanced query, and counts those", async () => {
            const wrapper = mount(SavedSearchesTab, {
                props: { onlyAdvancedQueries: true, navigatesOnRun: false },
            });
            await flushPromises();

            expect(cardNames(wrapper)).toEqual(["Iron samples"]);
            expect(scopeTab(wrapper, "Shared with me").text()).toContain("0");
        });

        it("emits the search to run instead of going to Simple Search", async () => {
            const wrapper = mount(SavedSearchesTab, {
                props: { onlyAdvancedQueries: true, navigatesOnRun: false },
            });
            await flushPromises();

            await wrapper
                .find(".saved-search-card-run-target")
                .trigger("click");

            expect(wrapper.emitted("run-search")).toEqual([
                [
                    {
                        queryDefinition: ADVANCED_DEFINITION,
                        searchName: "Iron samples",
                    },
                ],
            ]);
            expect(mocks.routerPush).not.toHaveBeenCalled();
            expect(mocks.setPendingSearch).not.toHaveBeenCalled();
        });

        it("explains an empty list in terms of advanced searches", async () => {
            respondWith(MINE, SHARED);
            const wrapper = mount(SavedSearchesTab, {
                props: { onlyAdvancedQueries: true },
            });
            await flushPromises();

            expect(wrapper.text()).toContain(
                "You haven't saved any advanced searches yet",
            );
        });
    });
});
