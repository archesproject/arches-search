import { nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ResultsToolbar from "@/arches_search/SimpleSearch/components/ResultsToolbar.vue";

import { LOADING_CUE_DELAY_MILLISECONDS } from "@/arches_search/composables/useDelayedFlag.ts";

import {
    RESULTS_SORT_CREATED_TIME,
    RESULTS_SORT_NAME,
    RESULTS_SORT_RELEVANCE,
} from "@/arches_search/SimpleSearch/types.ts";
import type {
    NodeFilterConfigNode,
    SortOption,
} from "@/arches_search/SimpleSearch/types.ts";

// The toolbar only reads shared search state, so give it a copy whose
// keywords each test can set.
const searchFiltersStub = vi.hoisted(() => ({
    termFilters: null as unknown as { value: { id: string }[] },
}));

vi.mock(
    "@/arches_search/SimpleSearch/composables/useSearchFilters.ts",
    async () => {
        const { ref } = await import("vue");
        searchFiltersStub.termFilters = ref<{ id: string }[]>([]);
        return {
            useSearchFilters: () => ({
                activeFilters: searchFiltersStub.termFilters,
                includeRelated: ref(false),
                setIncludeRelated: () => {},
            }),
        };
    },
);

// Stand-ins for the UI library's components; the select records the options it
// is given so the test can read them.
vi.mock("openvue/select", () => ({
    default: {
        name: "SelectStub",
        props: { options: { type: Array, default: () => [] } },
        template: "<div />",
    },
}));

vi.mock("openvue/toggleswitch", () => ({
    default: {
        name: "ToggleSwitchStub",
        props: { disabled: { type: Boolean, default: false } },
        template: "<input type='checkbox' :disabled='disabled' />",
    },
}));

vi.mock("openvue/button", () => ({
    default: {
        name: "ButtonStub",
        props: { label: { type: String, default: "" } },
        template: "<button type='button'>{{ label }}</button>",
    },
}));

function mountToolbar(
    sortableNodes: NodeFilterConfigNode[] = [],
    extraProps: Record<string, unknown> = {},
) {
    return mount(ResultsToolbar, {
        props: {
            ...extraProps,
            totalResults: 3,
            sortField: RESULTS_SORT_NAME,
            sortDirection: "asc",
            sortableNodes,
            showFilters: false,
            showMap: false,
            hasMapFilter: false,
            showTime: false,
            hasTimeFilter: false,
            showSavedSearches: false,
            showExportResults: false,
        },
    });
}

describe("ResultsToolbar buttons", () => {
    function buttonLabels(wrapper: ReturnType<typeof mountToolbar>): string[] {
        return wrapper.findAll("button").map((button) => button.text());
    }

    it("offers Save Search by default", () => {
        expect(buttonLabels(mountToolbar())).toContain("Save Search");
    });

    it("leaves Save Search out when the page asks it to", () => {
        expect(
            buttonLabels(mountToolbar([], { hideSaveSearchButton: true })),
        ).not.toContain("Save Search");
    });
});

describe("ResultsToolbar sorting", () => {
    it("offers the built-in sorts plus one option per sortable node", () => {
        const wrapper = mountToolbar([
            { node_alias: "nationality", label: "Nationality" },
        ] as NodeFilterConfigNode[]);

        const options: SortOption[] = wrapper
            .findComponent({ name: "SelectStub" })
            .props("options");

        expect(options).toEqual([
            { label: "Relevance", value: RESULTS_SORT_RELEVANCE },
            { label: "Title", value: RESULTS_SORT_NAME },
            { label: "Date created", value: RESULTS_SORT_CREATED_TIME },
            { label: "Nationality", value: "node:nationality" },
        ]);
    });

    it("emits the opposite direction when the direction button is clicked", async () => {
        const wrapper = mountToolbar();

        await wrapper.find(".sort-direction-btn").trigger("click");
        await wrapper.setProps({ sortDirection: "desc" });
        await wrapper.find(".sort-direction-btn").trigger("click");

        expect(wrapper.emitted("update:sortDirection")).toEqual([
            ["desc"],
            ["asc"],
        ]);
    });
});

describe("ResultsToolbar Include Related", () => {
    beforeEach(() => {
        searchFiltersStub.termFilters.value = [];
    });

    it("is disabled, saying why, while the search has no keyword", () => {
        const wrapper = mountToolbar();

        expect(
            wrapper
                .findComponent({ name: "ToggleSwitchStub" })
                .props("disabled"),
        ).toBe(true);
        expect(wrapper.find(".include-related").attributes("title")).toBe(
            "Add a keyword to include related resources.",
        );
    });

    it("can be switched once the search has a keyword", () => {
        searchFiltersStub.termFilters.value = [{ id: "pyrite" }];
        const wrapper = mountToolbar();

        expect(
            wrapper
                .findComponent({ name: "ToggleSwitchStub" })
                .props("disabled"),
        ).toBe(false);
        expect(
            wrapper.find(".include-related").attributes("title"),
        ).toBeUndefined();
    });
});

describe("ResultsToolbar searching state", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("shows the count while no search is running", () => {
        const wrapper = mountToolbar();

        // The test translator leaves placeholders unfilled
        expect(wrapper.find(".results-label").text()).toBe("%{count} results");
        expect(wrapper.find(".results-label-spinner").exists()).toBe(false);
    });

    it("says Searching once a search has run past the delay", async () => {
        const wrapper = mountToolbar([], { isSearching: true });
        expect(wrapper.find(".results-label").text()).toBe("%{count} results");

        vi.advanceTimersByTime(LOADING_CUE_DELAY_MILLISECONDS);
        await nextTick();

        expect(wrapper.find(".results-label").text()).toBe("Searching…");
        expect(wrapper.find(".results-label-spinner").exists()).toBe(true);
        expect(wrapper.find(".results-label").attributes("role")).toBe(
            "status",
        );
    });
});
