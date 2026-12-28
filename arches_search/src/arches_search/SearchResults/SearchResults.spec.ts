import { defineComponent, h, nextTick, ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import SearchResults from "@/arches_search/SearchResults/SearchResults.vue";
import { LOADING_CUE_DELAY_MILLISECONDS } from "@/arches_search/composables/useDelayedFlag.ts";
import { provideResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";

import type { Ref } from "vue";
import type { SearchResults as SearchResultsData } from "@/arches_search/AdvancedSearch/types.ts";
import type { ResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";

vi.mock("@/arches_search/SearchResults/api.ts", () => ({
    fetchResourceDescriptors: vi.fn().mockResolvedValue({}),
    fetchResourceInstanceLifecycleStates: vi.fn().mockResolvedValue([]),
    fetchSearchReportConfig: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/arches_search/SearchResults/SearchResultCard.vue", () => ({
    default: {
        name: "SearchResultCardStub",
        props: { resourceInstanceId: { type: String, required: true } },
        template: "<div class='card-stub'>{{ resourceInstanceId }}</div>",
    },
}));

vi.mock("openvue/button", () => ({
    default: {
        name: "ButtonStub",
        props: { label: { type: String, default: "" } },
        template: "<button type='button'>{{ label }}</button>",
    },
}));

vi.mock("openvue/progressbar", () => ({
    default: {
        name: "ProgressBarStub",
        template: "<div class='progress-stub' />",
    },
}));

vi.mock("openvue/skeleton", () => ({
    default: { name: "SkeletonStub", template: "<div />" },
}));

interface ResultsPage {
    page: number;
    totalResults: number;
    hasNext: boolean;
}

function searchResultsFor(
    resourceIds: string[],
    resultsPage?: ResultsPage,
): SearchResultsData {
    return {
        resources: resourceIds.map((resourceId) => ({
            resourceinstanceid: resourceId,
            createdtime: "",
            graph_id: "graph",
        })),
        aggregations: {},
        pagination: {
            page: resultsPage?.page ?? 1,
            page_size: resourceIds.length,
            total_results: resultsPage?.totalResults ?? resourceIds.length,
            total_pages: 1,
            has_next: resultsPage?.hasNext ?? false,
            has_previous: false,
        },
    };
}

interface MountOptions {
    isLoadingNewResults?: boolean;
    resultsPage?: ResultsPage;
}

function mountWithSelection(
    resourceIds: string[],
    { isLoadingNewResults = false, resultsPage }: MountOptions = {},
): {
    wrapper: ReturnType<typeof mount>;
    selection: ResultsMapSelection;
    isSearching: Ref<boolean>;
} {
    let selection: ResultsMapSelection | null = null;
    const isSearching = ref(false);
    const Host = defineComponent({
        setup() {
            selection = provideResultsMapSelection({ openMap: vi.fn() });
            return () =>
                h(SearchResults, {
                    results: searchResultsFor(resourceIds, resultsPage),
                    isSearching: isSearching.value,
                    isLoadingNewResults,
                    graphModels: [],
                });
        },
    });
    const wrapper = mount(Host);
    return { wrapper, selection: selection!, isSearching };
}

function cardOrder(wrapper: ReturnType<typeof mount>): string[] {
    return wrapper.findAll(".card-stub").map((card) => card.text());
}

describe("search results with a record pinned from the map", () => {
    it("lists the pinned record first, without a duplicate, until it is unpinned", async () => {
        const { wrapper, selection } = mountWithSelection([
            "first",
            "second",
            "third",
        ]);
        await flushPromises();
        expect(cardOrder(wrapper)).toEqual(["first", "second", "third"]);

        selection.pinnedResourceId.value = "second";
        await flushPromises();
        expect(cardOrder(wrapper)).toEqual(["second", "first", "third"]);

        await wrapper.find(".search-results-unpin").trigger("click");
        expect(cardOrder(wrapper)).toEqual(["first", "second", "third"]);
    });
});

describe("search results while new results load", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it("shows neither the bar nor dimming when nothing is loading", async () => {
        const { wrapper } = mountWithSelection(["first"]);
        await flushPromises();

        expect(wrapper.find(".progress-stub").exists()).toBe(false);
        expect(wrapper.find(".search-results-body-stale").exists()).toBe(false);
        expect(wrapper.find(".search-results").attributes("aria-busy")).toBe(
            "false",
        );
    });

    it("dims the listed results and shows the bar after the delay", async () => {
        vi.useFakeTimers();
        const { wrapper } = mountWithSelection(["first"], {
            isLoadingNewResults: true,
        });
        await nextTick();
        expect(wrapper.find(".search-results").attributes("aria-busy")).toBe(
            "true",
        );
        expect(wrapper.find(".progress-stub").exists()).toBe(false);

        vi.advanceTimersByTime(LOADING_CUE_DELAY_MILLISECONDS);
        await nextTick();

        expect(wrapper.find(".progress-stub").exists()).toBe(true);
        expect(wrapper.find(".search-results-body-stale").exists()).toBe(true);
    });
});

describe("search results while the next page loads", () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    function mountPagedResults(resultsPage: ResultsPage): {
        wrapper: ReturnType<typeof mount>;
        isSearching: Ref<boolean>;
    } {
        return mountWithSelection(["first", "second"], { resultsPage });
    }

    async function scrollToEnd(
        wrapper: ReturnType<typeof mount>,
    ): Promise<void> {
        // jsdom lays nothing out, so the list is always scrolled to its end
        await wrapper.find(".search-results-body").trigger("scroll");
    }

    it("says how many are listed so far while more pages remain", async () => {
        const { wrapper } = mountPagedResults({
            page: 1,
            totalResults: 40,
            hasNext: true,
        });
        await flushPromises();

        expect(wrapper.find(".search-results-footer").text()).toBe(
            "— %{shownCount} of %{count} results —",
        );
        expect(wrapper.find(".search-results-list-end").text()).toBe("");
    });

    it("shows the next page loading after the delay, until it arrives", async () => {
        vi.useFakeTimers();
        const { wrapper, isSearching } = mountPagedResults({
            page: 1,
            totalResults: 40,
            hasNext: true,
        });
        await nextTick();

        await scrollToEnd(wrapper);
        expect(wrapper.find(".search-results").attributes("aria-busy")).toBe(
            "true",
        );
        expect(wrapper.find(".search-results-list-end").text()).toBe("");

        vi.advanceTimersByTime(LOADING_CUE_DELAY_MILLISECONDS);
        await nextTick();
        expect(wrapper.find(".search-results-list-end").text()).toBe(
            "Loading more results…",
        );

        isSearching.value = true;
        await nextTick();
        isSearching.value = false;
        await nextTick();
        expect(wrapper.find(".search-results-list-end").text()).toBe("");
        expect(wrapper.find(".search-results").attributes("aria-busy")).toBe(
            "false",
        );
    });

    it("asks for no page and shows no loading when there are no more", async () => {
        vi.useFakeTimers();
        const { wrapper } = mountPagedResults({
            page: 1,
            totalResults: 2,
            hasNext: false,
        });
        await nextTick();

        await scrollToEnd(wrapper);
        vi.advanceTimersByTime(LOADING_CUE_DELAY_MILLISECONDS);
        await nextTick();

        expect(
            wrapper.findComponent(SearchResults).emitted("request-page"),
        ).toBe(undefined);
        expect(wrapper.find(".search-results-list-end").text()).toBe("");
        expect(wrapper.find(".search-results-footer").text()).toBe(
            "— %{count} results —",
        );
    });

    it("marks the end once the last of several pages is listed", async () => {
        const { wrapper } = mountPagedResults({
            page: 2,
            totalResults: 2,
            hasNext: false,
        });
        await flushPromises();

        expect(wrapper.find(".search-results-list-end").text()).toBe(
            "End of results",
        );
    });
});
