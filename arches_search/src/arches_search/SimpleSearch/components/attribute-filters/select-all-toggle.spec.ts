import { describe, expect, it } from "vitest";

import {
    areAllShownSelected,
    toggleAllShown,
} from "@/arches_search/SimpleSearch/components/attribute-filters/select-all-toggle.ts";

import type { ReferenceSelectNodeValue } from "@/arches_controlled_lists/datatypes/reference-select/types.ts";

function item(uri: string): ReferenceSelectNodeValue {
    return { uri } as ReferenceSelectNodeValue;
}

const RED = item("red");
const GREEN = item("green");
const BLUE = item("blue");

function uris(values: ReferenceSelectNodeValue[]): string[] {
    return values.map((value) => value.uri);
}

describe("areAllShownSelected", () => {
    it("is false when some shown options are unselected", () => {
        expect(areAllShownSelected([RED, GREEN], [RED])).toBe(false);
    });

    it("is true when every shown option is selected", () => {
        expect(areAllShownSelected([RED, GREEN], [GREEN, RED, BLUE])).toBe(
            true,
        );
    });

    it("is false for an empty list", () => {
        expect(areAllShownSelected([], [RED])).toBe(false);
    });
});

describe("toggleAllShown", () => {
    it("adds the unselected shown options, keeping existing ones", () => {
        expect(uris(toggleAllShown([RED, GREEN], [BLUE, RED]))).toEqual([
            "blue",
            "red",
            "green",
        ]);
    });

    it("clears only the shown options when all are selected", () => {
        expect(uris(toggleAllShown([RED, GREEN], [RED, BLUE, GREEN]))).toEqual([
            "blue",
        ]);
    });

    it("leaves the selection alone for an empty list", () => {
        expect(uris(toggleAllShown([], [RED]))).toEqual(["red"]);
    });
});
