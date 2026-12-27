import { describe, expect, it } from "vitest";

import {
    SORT_A_TO_Z,
    SORT_NEWEST,
    SORT_OLDEST,
    SORT_Z_TO_A,
    filterSavedSearches,
    hasAdvancedQuery,
    isDynamicQuery,
    sortSavedSearches,
    splitByMatch,
} from "@/arches_search/SearchLanding/saved-searches.ts";

import type { SavedSearch } from "@/arches_search/SimpleSearch/types.ts";

function makeSearch(
    name: string,
    overrides: Partial<SavedSearch> = {},
): SavedSearch {
    return {
        savedsearchid: name,
        name,
        description: "",
        query_definition: { groups: [] },
        created_at: "2026-01-01T00:00:00Z",
        creator: { id: 1, username: "admin" },
        ...overrides,
    };
}

describe("isDynamicQuery", () => {
    it("treats a definition with groups or terms as dynamic", () => {
        expect(isDynamicQuery(makeSearch("a"))).toBe(true);
        expect(
            isDynamicQuery(
                makeSearch("b", { query_definition: { terms: [] } }),
            ),
        ).toBe(true);
    });

    it("treats anything else as saved results", () => {
        expect(
            isDynamicQuery(
                makeSearch("c", { query_definition: { resourceids: [] } }),
            ),
        ).toBe(false);
    });
});

describe("hasAdvancedQuery", () => {
    it("is true only for a definition holding an advanced query", () => {
        const advanced = makeSearch("advanced", {
            query_definition: {
                terms: [],
                queries: { advancedQuery: { graph_slug: "item" } },
            },
        });
        const simple = makeSearch("simple", {
            query_definition: {
                terms: [],
                queries: { timeFilter: { graph_slug: "item" } },
            },
        });

        expect(hasAdvancedQuery(advanced)).toBe(true);
        expect(hasAdvancedQuery(simple)).toBe(false);
        expect(hasAdvancedQuery(makeSearch("legacy"))).toBe(false);
    });
});

describe("filterSavedSearches", () => {
    const searches = [
        makeSearch("Stone samples"),
        makeSearch("glass", { description: "Includes STONE inlay" }),
        makeSearch("wood"),
    ];

    it("returns everything for blank filter text", () => {
        expect(filterSavedSearches(searches, "  ")).toBe(searches);
    });

    it("matches name or description, ignoring case and surrounding spaces", () => {
        expect(
            filterSavedSearches(searches, " stone ").map(
                (search) => search.name,
            ),
        ).toEqual(["Stone samples", "glass"]);
    });
});

describe("sortSavedSearches", () => {
    const older = makeSearch("beta", { created_at: "2025-01-01T00:00:00Z" });
    const newer = makeSearch("alpha", { created_at: "2026-06-01T00:00:00Z" });

    it.each([
        [SORT_A_TO_Z, ["alpha", "beta"]],
        [SORT_Z_TO_A, ["beta", "alpha"]],
        [SORT_NEWEST, ["alpha", "beta"]],
        [SORT_OLDEST, ["beta", "alpha"]],
    ] as const)("sorts by %s", (sortValue, expectedNames) => {
        expect(
            sortSavedSearches([older, newer], sortValue).map(
                (search) => search.name,
            ),
        ).toEqual(expectedNames);
    });

    it("does not change the array it was given", () => {
        const searches = [older, newer];
        sortSavedSearches(searches, SORT_A_TO_Z);
        expect(searches).toEqual([older, newer]);
    });
});

describe("splitByMatch", () => {
    it("returns the whole text unmarked for blank filter text", () => {
        expect(splitByMatch("stone", "")).toEqual([
            { text: "stone", isMatch: false },
        ]);
    });

    it("marks every match and keeps the original letter case", () => {
        expect(splitByMatch("Stone and stone", "STONE")).toEqual([
            { text: "Stone", isMatch: true },
            { text: " and ", isMatch: false },
            { text: "stone", isMatch: true },
        ]);
    });

    it("returns the text unmarked when nothing matches", () => {
        expect(splitByMatch("glass", "wood")).toEqual([
            { text: "glass", isMatch: false },
        ]);
    });
});
