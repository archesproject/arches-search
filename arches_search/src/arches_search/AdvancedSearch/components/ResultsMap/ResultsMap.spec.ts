import { computed, ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ResultsMap from "@/arches_search/AdvancedSearch/components/ResultsMap/ResultsMap.vue";

import type { FeatureCollection } from "geojson";
import type { LabeledLocationCondition } from "@/arches_search/AdvancedSearch/composables/useLocationConditions.ts";
import type { LocationSummary } from "@/arches_search/SimpleSearch/types.ts";

const AREA: FeatureCollection = {
    type: "FeatureCollection",
    features: [
        {
            type: "Feature",
            properties: { rowId: "row-1" },
            geometry: { type: "Point", coordinates: [-117, 39] },
        },
    ],
};

const mocks = vi.hoisted(() => ({
    conditions: { value: [] as LabeledLocationCondition[] },
    openRowPanel: vi.fn(),
    addRow: vi.fn(),
    fitBounds: vi.fn(),
}));

vi.mock("vue3-gettext", () => {
    function fill(text: string, values: Record<string, string> = {}): string {
        return text.replace(
            /%\{(\w+)\}/g,
            (_, key: string) => values[key] ?? "",
        );
    }
    return {
        useGettext: () => ({
            $gettext: fill,
            $ngettext: (
                singular: string,
                plural: string,
                count: number,
                values: Record<string, string>,
            ) => fill(count === 1 ? singular : plural, values),
        }),
    };
});

vi.mock(
    "@/arches_search/AdvancedSearch/composables/useLocationConditions.ts",
    () => ({
        useLocationConditions: () => ({
            conditions: computed(() => mocks.conditions.value),
            areas: computed<FeatureCollection>(() => ({
                type: "FeatureCollection",
                features: mocks.conditions.value.flatMap(
                    (condition) => condition.area.features,
                ),
            })),
        }),
    }),
);

vi.mock(
    "@/arches_search/AdvancedSearch/composables/useQueryBuilder.ts",
    () => ({
        useQueryBuilder: () => ({
            root: ref({ id: "root-group" }),
            openRowPanel: mocks.openRowPanel,
            addRow: mocks.addRow,
        }),
    }),
);

vi.mock(
    "@/arches_search/SimpleSearch/composables/useResultsMapFocus.ts",
    () => ({
        useResultsMapFocus: vi.fn(),
    }),
);

vi.mock(
    "@/arches_search/SimpleSearch/composables/useResultsMapHover.ts",
    () => ({
        useResultsMapHover: () => ({
            addResultsHoverLayers: vi.fn(),
            listenForResultsHover: vi.fn(),
        }),
    }),
);

vi.mock(
    "@/arches_vue_components/components/MapComponent/MapComponent.vue",
    () => ({
        default: {
            name: "MapComponentStub",
            props: {
                value: { type: Object, default: null },
                isReadOnly: { type: Boolean, default: false },
            },
            emits: ["ready", "update:overlays"],
            setup() {
                return {
                    map: {
                        fitBounds: mocks.fitBounds,
                        areTilesLoaded: () => true,
                        getSource: () => ({ setTiles: vi.fn() }),
                        on: vi.fn(),
                        off: vi.fn(),
                    },
                };
            },
            template: "<div class='map-stub' />",
        },
    }),
);

vi.mock("openvue/button", () => ({
    default: {
        name: "ButtonStub",
        props: { label: { type: String, default: "" } },
        emits: ["click"],
        template:
            "<button type='button' @click=\"$emit('click', $event)\">{{ label }}</button>",
    },
}));

function condition(rowId: string, label: string): LabeledLocationCondition {
    return {
        rowId,
        graphSlug: "place",
        nodeAlias: "coordinates",
        area: AREA,
        label,
    };
}

function mountMap(
    props: Partial<{
        tileUrl: string | null;
        locationSummary: LocationSummary | null;
        totalCount: number;
        isStale: boolean;
        hasFailed: boolean;
    }> = {},
) {
    return mount(ResultsMap, {
        props: {
            tileUrl: "http://example.test/{z}/{x}/{y}.pbf",
            locationSummary: { located_count: 3, bounds: [-120, 35, -114, 42] },
            totalCount: 5,
            isStale: false,
            hasFailed: false,
            ...props,
        },
    });
}

function buttonLabelled(wrapper: ReturnType<typeof mountMap>, label: string) {
    return wrapper.findAll("button").find((button) => button.text() === label);
}

describe("ResultsMap", () => {
    beforeEach(() => {
        mocks.conditions.value = [];
        mocks.openRowPanel.mockReset();
        mocks.addRow.mockReset();
        mocks.addRow.mockReturnValue("new-row");
        mocks.fitBounds.mockReset();
    });

    it("says how many results it shows, and that it only shows them", () => {
        const wrapper = mountMap();

        expect(wrapper.find(".results-map-count").text()).toBe(
            "Showing 3 of 5 results on the map",
        );
        expect(wrapper.find("[role='note']").text()).toContain(
            "To change where the search looks, edit a location condition in the query.",
        );
    });

    it("is a read-only map with no drawing tools", () => {
        const wrapper = mountMap();

        expect(
            wrapper
                .findComponent({ name: "MapComponentStub" })
                .props("isReadOnly"),
        ).toBe(true);
    });

    it("draws the query's areas and links each back to its condition", async () => {
        mocks.conditions.value = [condition("row-1", "Place: Coordinates")];
        const wrapper = mountMap();

        expect(
            wrapper.findComponent({ name: "MapComponentStub" }).props("value"),
        ).toEqual(AREA);
        expect(wrapper.find(".results-map-condition").text()).toContain(
            "Place: Coordinates",
        );
        expect(buttonLabelled(wrapper, "Add location condition")).toBe(
            undefined,
        );

        await buttonLabelled(wrapper, "Edit")!.trigger("click");

        expect(mocks.openRowPanel).toHaveBeenCalledWith("row-1");
    });

    it("offers to add a location condition when the query has none", async () => {
        const wrapper = mountMap();

        expect(
            wrapper.findComponent({ name: "MapComponentStub" }).props("value"),
        ).toBe(null);

        await buttonLabelled(wrapper, "Add location condition")!.trigger(
            "click",
        );

        expect(mocks.addRow).toHaveBeenCalledWith("root-group");
    });

    it("warns when the query has changed since the search", () => {
        expect(mountMap().find(".results-map-stale").exists()).toBe(false);
        expect(
            mountMap({ isStale: true }).find(".results-map-stale").text(),
        ).toContain("The query has changed since this search.");
    });

    it("offers to search again from the warning", async () => {
        const wrapper = mountMap({ isStale: true });

        await buttonLabelled(wrapper, "Search again")!.trigger("click");

        expect(wrapper.emitted("search")).toHaveLength(1);
    });

    it("says so when no result has a location", () => {
        const wrapper = mountMap({
            locationSummary: { located_count: 0, bounds: null },
        });

        expect(wrapper.find(".results-map-overlay-message").text()).toBe(
            "None of these results has a location to show.",
        );
    });

    it("says so when the results could not be drawn", () => {
        const wrapper = mountMap({ locationSummary: null, hasFailed: true });

        expect(wrapper.find(".results-map-count").text()).toBe(
            "Map of results",
        );
        expect(wrapper.find(".results-map-overlay-message").text()).toBe(
            "The results could not be drawn on the map.",
        );
    });

    it("fits the map to the results once it is ready", async () => {
        const wrapper = mountMap();

        wrapper.findComponent({ name: "MapComponentStub" }).vm.$emit("ready");
        await flushPromises();

        expect(mocks.fitBounds).toHaveBeenCalledWith(
            [
                [-120, 35],
                [-114, 42],
            ],
            expect.objectContaining({ maxZoom: 14 }),
        );
    });
});
