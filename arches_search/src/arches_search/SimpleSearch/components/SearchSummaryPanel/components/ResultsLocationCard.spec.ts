import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import ResultsLocationCard from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/components/ResultsLocationCard.vue";

import type { FeatureCollection } from "geojson";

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

// A map cannot draw in jsdom
vi.mock(
    "@/arches_vue_components/components/MapComponent/MapComponent.vue",
    () => ({
        default: {
            name: "MapComponentStub",
            props: { value: { type: Object, default: null } },
            template: "<div class='map-stub'></div>",
        },
    }),
);

const AREA: FeatureCollection = {
    type: "FeatureCollection",
    features: [
        {
            type: "Feature",
            properties: {},
            geometry: { type: "Point", coordinates: [-116, 40] },
        },
    ],
};

function mountCard(
    props: Partial<InstanceType<typeof ResultsLocationCard>["$props"]> = {},
) {
    return mount(ResultsLocationCard, {
        props: { locatedCount: 5, totalCount: 12, ...props },
    });
}

describe("ResultsLocationCard", () => {
    it("previews the map and counts the located results", () => {
        const wrapper = mountCard();

        expect(wrapper.find(".map-stub").exists()).toBe(true);
        expect(wrapper.find(".located-text").text()).toBe(
            "5 of 12 results have a location",
        );
        expect(wrapper.find(".note").text()).toBe(
            "Results without a location are not on the map.",
        );
    });

    it("draws the drawn area on the preview and says what it is", () => {
        const wrapper = mountCard({
            locatedCount: 4,
            totalCount: 4,
            mapFilter: AREA,
        });

        expect(
            wrapper.findComponent({ name: "MapComponentStub" }).props("value"),
        ).toEqual(AREA);
        expect(wrapper.find(".note").text()).toBe(
            "The outline is the area you drew. Every result is inside it.",
        );
    });

    it("skips the preview when too few results have a location", () => {
        const wrapper = mountCard({ locatedCount: 1, totalCount: 6 });

        expect(wrapper.find(".map-stub").exists()).toBe(false);
        expect(wrapper.find(".located-text").text()).toBe(
            "1 of 6 results has a location",
        );
        expect(wrapper.find(".note").text()).toContain("Too few");
    });

    it("says when no result has a location", () => {
        const wrapper = mountCard({ locatedCount: 0, totalCount: 6 });

        expect(wrapper.find(".map-stub").exists()).toBe(false);
        expect(wrapper.find(".located-text").text()).toBe(
            "None of these results has a location.",
        );
        expect(wrapper.find(".located-bar").exists()).toBe(false);
        expect(wrapper.find(".note").exists()).toBe(false);
    });

    it("says the counts are on their way, without map or bar", () => {
        const wrapper = mountCard({ isLoading: true });

        expect(wrapper.find(".located-text").text()).toBe(
            "Finding where the results are…",
        );
        expect(wrapper.find(".located-text").attributes("role")).toBe("status");
        expect(wrapper.find(".map-stub").exists()).toBe(false);
        expect(wrapper.find(".located-bar").exists()).toBe(false);
        expect(wrapper.find(".note").exists()).toBe(false);
    });

    it("says when the counts are not available, and points to the map", () => {
        const wrapper = mountCard({ isUnavailable: true });

        expect(wrapper.find(".located-text").text()).toBe(
            "The results' locations could not be counted.",
        );
        expect(wrapper.find(".note").text()).toBe(
            "Map, in the toolbar, shows where they are.",
        );
        expect(wrapper.find(".map-stub").exists()).toBe(false);
        expect(wrapper.find(".located-bar").exists()).toBe(false);
    });

    it("asks to filter by area from Filter", async () => {
        const wrapper = mountCard();

        const filterButton = wrapper.find(".heading-row .filter-action");
        expect(filterButton.text()).toBe("Filter");
        await filterButton.trigger("click");

        expect(wrapper.emitted("filter-by-area")).toHaveLength(1);
    });
});
