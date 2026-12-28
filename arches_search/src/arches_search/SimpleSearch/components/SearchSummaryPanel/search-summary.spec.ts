import { describe, expect, it } from "vitest";

import {
    SAVED_SEARCH_CHANGE_AREA,
    SAVED_SEARCH_CHANGE_SORT,
    SAVED_SEARCH_CHANGE_TERMS,
    SAVED_SEARCH_CHANGE_TYPES,
    buildSearchSummary,
    combineBounds,
    describeMapFilter,
    describeSavedSearchChanges,
    findSavedSearchChanges,
    shouldPreviewMap,
} from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/search-summary.ts";
import {
    ACTIVE_FILTER_KIND_TERM,
    TERM_KIND_CONTROLLED_TERM,
    TERM_KIND_RECORD,
} from "@/arches_search/SimpleSearch/types.ts";

import type { FeatureCollection } from "geojson";
import type { SearchSummaryInput } from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/search-summary.ts";
import type { SearchDefinition } from "@/arches_search/SimpleSearch/types.ts";

function interpolate(
    message: string,
    parameters: Record<string, string> = {},
): string {
    return message.replace(
        /%\{(\w+)\}/g,
        (_, key: string) => parameters[key] ?? "",
    );
}

const $gettext = interpolate;
const $ngettext = (
    singular: string,
    plural: string,
    count: number,
    parameters?: Record<string, string>,
): string => interpolate(count === 1 ? singular : plural, parameters);

function makeInput(
    overrides: Partial<SearchSummaryInput> = {},
): SearchSummaryInput {
    return {
        terms: [],
        typeLabels: [],
        filters: [],
        isAreaOnly: false,
        savedSearchName: null,
        savedSearchDescription: null,
        changes: new Set(),
        includeRelated: false,
        sortLabel: null,
        typeDescription: null,
        locale: "en",
        ...overrides,
    };
}

function polygon(properties: Record<string, unknown> = {}): FeatureCollection {
    return {
        type: "FeatureCollection",
        features: [
            {
                type: "Feature",
                properties,
                geometry: {
                    type: "Polygon",
                    coordinates: [
                        [
                            [-116, 40],
                            [-115, 40],
                            [-115, 41],
                            [-116, 40],
                        ],
                    ],
                },
            },
        ],
    };
}

function makeDefinition(
    overrides: Partial<SearchDefinition> = {},
): SearchDefinition {
    return {
        terms: [],
        queries: {},
        graphSlugs: [],
        mapFilter: null,
        sort: [],
        includeRelated: false,
        ...overrides,
    };
}

describe("buildSearchSummary", () => {
    it("names a single typed term in quotes, with types as its only row", () => {
        const summary = buildSearchSummary(
            makeInput({
                terms: [{ text: "pyrite", kind: ACTIVE_FILTER_KIND_TERM }],
            }),
            $gettext,
            $ngettext,
        );

        expect(summary.kind).toBe("Search term");
        expect(summary.title).toBe("“pyrite”");
        expect(summary.rows.map((row) => [row.label, row.value])).toEqual([
            ["Types", "All types"],
        ]);
    });

    it("counts terms and filters, and lists every term in a row", () => {
        const summary = buildSearchSummary(
            makeInput({
                terms: [
                    { text: "pyrite", kind: ACTIVE_FILTER_KIND_TERM },
                    {
                        text: "Sulfide minerals",
                        kind: TERM_KIND_CONTROLLED_TERM,
                    },
                    { text: "Science Building A", kind: TERM_KIND_RECORD },
                ],
                typeLabels: ["Reference Item"],
                filters: [
                    {
                        id: "mapFilter",
                        label: "Area",
                        value: "Polygon",
                        isChanged: false,
                    },
                    {
                        id: "time",
                        label: "Date",
                        value: "2020 – 2025",
                        isChanged: false,
                    },
                ],
            }),
            $gettext,
            $ngettext,
        );

        expect(summary.kind).toBe("3 search terms + 2 filters");
        expect(summary.title).toBe(
            "“pyrite”, Sulfide minerals, and Science Building A",
        );
        expect(summary.rows.map((row) => row.label)).toEqual([
            "Searched for",
            "Types",
            "Area",
            "Date",
        ]);
        expect(summary.rows[0].value).toBe(
            "“pyrite”, Sulfide minerals (term), and Science Building A (resource)",
        );
    });

    it("calls a search of drawn areas alone an area search, titled by the area", () => {
        const summary = buildSearchSummary(
            makeInput({
                filters: [
                    {
                        id: "mapFilter",
                        label: "Area",
                        value: "Polygon + 50 m",
                        isChanged: false,
                    },
                ],
                isAreaOnly: true,
            }),
            $gettext,
            $ngettext,
        );

        expect(summary.kind).toBe("Area search");
        expect(summary.title).toBe("Polygon + 50 m");
    });

    it("describes a search of one type alone with the type's description", () => {
        const summary = buildSearchSummary(
            makeInput({
                typeLabels: ["Person"],
                typeDescription: "People in the collections.",
            }),
            $gettext,
            $ngettext,
        );

        expect(summary.kind).toBe("Resource type");
        expect(summary.title).toBe("Person");
        expect(summary.description).toBe("People in the collections.");
    });

    it("leaves the description out once anything else narrows the search", () => {
        const summary = buildSearchSummary(
            makeInput({
                terms: [{ text: "pyrite", kind: ACTIVE_FILTER_KIND_TERM }],
                typeLabels: ["Person"],
                typeDescription: "People in the collections.",
            }),
            $gettext,
            $ngettext,
        );

        expect(summary.description).toBeNull();
    });

    it("titles a saved search by its name and marks what changed", () => {
        const summary = buildSearchSummary(
            makeInput({
                savedSearchName: "Mineral samples",
                terms: [{ text: "mineral", kind: ACTIVE_FILTER_KIND_TERM }],
                changes: new Set([SAVED_SEARCH_CHANGE_SORT]),
                sortLabel: "Title, descending",
            }),
            $gettext,
            $ngettext,
        );

        expect(summary.kind).toBe("Saved search");
        expect(summary.title).toBe("Mineral samples");
        expect(
            summary.rows.map((row) => [row.label, row.value, row.isChanged]),
        ).toEqual([
            ["Searched for", "“mineral”", false],
            ["Types", "All types", false],
            ["Sort", "Title, descending", true],
        ]);
    });

    it("describes a saved search by its own description", () => {
        const summary = buildSearchSummary(
            makeInput({
                savedSearchName: "Mineral samples",
                savedSearchDescription: "  Minerals from the 2024 survey  ",
                typeLabels: ["Place"],
                typeDescription: "An area on the earth's surface",
            }),
            $gettext,
            $ngettext,
        );

        expect(summary.description).toBe("Minerals from the 2024 survey");
        expect(summary.isDescriptionPlaceholder).toBe(false);
    });

    it("says a saved search without a description has none", () => {
        for (const savedSearchDescription of [null, "", "   "]) {
            const summary = buildSearchSummary(
                makeInput({
                    savedSearchName: "Mineral samples",
                    savedSearchDescription,
                }),
                $gettext,
                $ngettext,
            );

            expect(summary.description).toBe("No description available");
            expect(summary.isDescriptionPlaceholder).toBe(true);
        }
    });

    it("has no placeholder for a search that is not saved", () => {
        const summary = buildSearchSummary(makeInput(), $gettext, $ngettext);

        expect(summary.description).toBeNull();
        expect(summary.isDescriptionPlaceholder).toBe(false);
    });

    it("hides Include related and Sort at their defaults", () => {
        const summary = buildSearchSummary(makeInput(), $gettext, $ngettext);

        expect(summary.kind).toBe("No search term or filters");
        expect(summary.title).toBe("All resources");
        expect(summary.rows.map((row) => row.label)).toEqual(["Types"]);
    });

    it("shows Include related when it is on", () => {
        const summary = buildSearchSummary(
            makeInput({ includeRelated: true }),
            $gettext,
            $ngettext,
        );

        expect(summary.rows.at(-1)).toMatchObject({
            label: "Include related",
            value: "On",
        });
    });
});

describe("describeSavedSearchChanges", () => {
    it("says nothing when nothing changed", () => {
        expect(describeSavedSearchChanges(new Set(), "en", $gettext)).toBe(
            null,
        );
    });

    it("lists what changed", () => {
        expect(
            describeSavedSearchChanges(
                new Set([SAVED_SEARCH_CHANGE_SORT, SAVED_SEARCH_CHANGE_AREA]),
                "en",
                $gettext,
            ),
        ).toBe("You changed the sort and area since last save.");
    });
});

describe("findSavedSearchChanges", () => {
    it("finds nothing without a saved search", () => {
        expect(findSavedSearchChanges(null, makeDefinition()).size).toBe(0);
    });

    it("ignores the order of the types", () => {
        const saved = makeDefinition({ graphSlugs: ["person", "place"] });
        const current = makeDefinition({ graphSlugs: ["place", "person"] });

        expect(findSavedSearchChanges(saved, current).size).toBe(0);
    });

    it("finds each part that differs", () => {
        const saved = makeDefinition();
        const current = makeDefinition({
            terms: [{ id: "term:pyrite", text: "pyrite", inverted: false }],
            graphSlugs: ["person"],
            mapFilter: polygon(),
        });

        expect([...findSavedSearchChanges(saved, current)]).toEqual([
            SAVED_SEARCH_CHANGE_TERMS,
            SAVED_SEARCH_CHANGE_TYPES,
            SAVED_SEARCH_CHANGE_AREA,
        ]);
    });
});

describe("describeMapFilter", () => {
    it("is null with no area drawn", () => {
        expect(describeMapFilter(null, $gettext, $ngettext)).toBeNull();
    });

    it("names the shape and its buffer", () => {
        expect(
            describeMapFilter(
                polygon({ buffer_distance: 50, buffer_units: "meters" }),
                $gettext,
                $ngettext,
            ),
        ).toBe("Polygon + 50 m");
    });

    it("names the shape alone without a buffer", () => {
        expect(describeMapFilter(polygon(), $gettext, $ngettext)).toBe(
            "Polygon",
        );
    });

    it("counts several areas", () => {
        const twoAreas = polygon();
        twoAreas.features.push(polygon().features[0]);

        expect(describeMapFilter(twoAreas, $gettext, $ngettext)).toBe(
            "2 areas",
        );
    });
});

describe("shouldPreviewMap", () => {
    it("previews once three results have a location", () => {
        expect(shouldPreviewMap(3, 100)).toBe(true);
    });

    it("previews when a quarter or more have one", () => {
        expect(shouldPreviewMap(1, 4)).toBe(true);
    });

    it("skips the preview for too few", () => {
        expect(shouldPreviewMap(1, 6)).toBe(false);
        expect(shouldPreviewMap(0, 6)).toBe(false);
    });
});

describe("combineBounds", () => {
    it("is null with nothing to box", () => {
        expect(combineBounds(null, null)).toBeNull();
    });

    it("boxes the results and the drawn area together", () => {
        expect(combineBounds([-117, 39.5, -116.5, 40.5], polygon())).toEqual([
            -117, 39.5, -115, 41,
        ]);
    });
});
