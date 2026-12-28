import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import YourSearchCard from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/components/YourSearchCard.vue";

import type { SummaryRow } from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/search-summary.ts";

function interpolate(
    message: string,
    parameters: Record<string, string> = {},
): string {
    return message.replace(
        /%\{(\w+)\}/g,
        (_, key: string) => parameters[key] ?? "",
    );
}

vi.mock("vue3-gettext", () => ({
    useGettext: () => ({
        $gettext: interpolate,
        $ngettext: (
            singular: string,
            plural: string,
            count: number,
            parameters?: Record<string, string>,
        ) => interpolate(count === 1 ? singular : plural, parameters),
        current: "en",
    }),
}));

vi.mock("openvue/button", () => ({
    default: {
        name: "ButtonStub",
        props: { label: { type: String, default: "" } },
        emits: ["click"],
        template:
            "<button type='button' @click=\"$emit('click', $event)\">{{ label }}</button>",
    },
}));

vi.mock("openvue/message", () => ({
    default: {
        name: "MessageStub",
        template: "<div class='message-stub'><slot /></div>",
    },
}));

vi.mock("openvue/tag", () => ({
    default: {
        name: "TagStub",
        props: { value: { type: String, default: "" } },
        template: "<span class='tag-stub'>{{ value }}</span>",
    },
}));

function makeRows(count: number): SummaryRow[] {
    return Array.from({ length: count }, (_, index) => ({
        id: `row-${index}`,
        label: `Label ${index}`,
        value: `Value ${index}`,
        isChanged: false,
    }));
}

function mountCard(
    props: Partial<InstanceType<typeof YourSearchCard>["$props"]> = {},
) {
    return mount(YourSearchCard, {
        props: {
            kind: "Search term",
            title: "“pyrite”",
            resultCount: 4,
            rows: makeRows(1),
            canClearFilters: true,
            ...props,
        },
    });
}

describe("YourSearchCard", () => {
    it("shows what was searched and the count", () => {
        const wrapper = mountCard();

        expect(wrapper.find(".kind").text()).toBe("Search term");
        expect(wrapper.find(".title").text()).toBe("“pyrite”");
        expect(wrapper.find(".count").text()).toBe("4 results");
    });

    it("shows a description under the title, set apart when a stand-in", () => {
        const described = mountCard({
            description: "Minerals from the 2024 survey",
        });
        const placeholder = mountCard({
            description: "No description available",
            isDescriptionPlaceholder: true,
        });

        expect(described.find(".description").text()).toBe(
            "Minerals from the 2024 survey",
        );
        expect(described.find(".description-placeholder").exists()).toBe(false);
        expect(placeholder.find(".description-placeholder").text()).toBe(
            "No description available",
        );
    });

    it("says how the count changed from the search before", () => {
        expect(
            mountCard({ previousResultCount: 12 }).find(".count-change").text(),
        ).toBe("narrowed from 12");
        expect(
            mountCard({ previousResultCount: 2 }).find(".count-change").text(),
        ).toBe("up from 2");
        expect(
            mountCard({ previousResultCount: 4 })
                .find(".count-change")
                .exists(),
        ).toBe(false);
    });

    it("folds rows past the third behind +N more, and opens them", async () => {
        const wrapper = mountCard({ rows: makeRows(5) });

        expect(wrapper.findAll(".summary-row")).toHaveLength(3);
        const toggle = wrapper.find(".toggle-rows");
        expect(toggle.text()).toBe("+2 more");
        expect(toggle.attributes("aria-expanded")).toBe("false");

        await toggle.trigger("click");

        expect(wrapper.findAll(".summary-row")).toHaveLength(5);
        expect(wrapper.find(".toggle-rows").text()).toBe("Show fewer");
        expect(wrapper.find(".toggle-rows").attributes("aria-expanded")).toBe(
            "true",
        );
    });

    it("has no toggle with three rows or fewer", () => {
        expect(
            mountCard({ rows: makeRows(3) })
                .find(".toggle-rows")
                .exists(),
        ).toBe(false);
    });

    it("tags changed rows and shows the saved search note", () => {
        const wrapper = mountCard({
            changesNote: "You changed the sort since last save.",
            rows: [
                { id: "sort", label: "Sort", value: "Title", isChanged: true },
            ],
        });

        expect(wrapper.find(".message-stub").text()).toContain(
            "You changed the sort since last save.",
        );
        expect(wrapper.find(".tag-stub").text()).toBe("Changed");
    });

    it("shows a filter's note when it is kept but not applied", () => {
        const wrapper = mountCard({
            rows: [
                {
                    id: "advancedQuery",
                    label: "Advanced search",
                    value: "Place",
                    isChanged: false,
                    note: "Not applied while Place is not selected.",
                },
            ],
        });

        expect(wrapper.find(".summary-row").classes()).toContain(
            "summary-row-inactive",
        );
        expect(wrapper.find(".summary-row-note").text()).toBe(
            "Not applied while Place is not selected.",
        );
    });

    it("emits clear-filters from its button", async () => {
        const wrapper = mountCard();

        await wrapper.find(".clear-filters").trigger("click");

        expect(wrapper.emitted("clear-filters")).toHaveLength(1);
    });

    it("has no Clear filters when there is nothing to clear", () => {
        expect(
            mountCard({ canClearFilters: false })
                .find(".clear-filters")
                .exists(),
        ).toBe(false);
    });

    it("emits save-search and open-search-library from their buttons", async () => {
        const wrapper = mountCard();

        await wrapper.find(".save-search").trigger("click");
        await wrapper.find(".search-library").trigger("click");

        expect(wrapper.emitted("save-search")).toHaveLength(1);
        expect(wrapper.emitted("open-search-library")).toHaveLength(1);
    });

    it("offers Save search and Search library with nothing to clear", () => {
        const wrapper = mountCard({ canClearFilters: false });

        expect(wrapper.find(".save-search").text()).toBe("Save search");
        expect(wrapper.find(".search-library").text()).toBe("Search library");
    });
});
