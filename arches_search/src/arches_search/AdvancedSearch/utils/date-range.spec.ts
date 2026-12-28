import { describe, expect, it } from "vitest";

import { isDateRangeReversed } from "@/arches_search/AdvancedSearch/utils/date-range.ts";

describe("isDateRangeReversed", () => {
    it.each([
        ["2001-05-04", "1999-01-01"],
        ["1950", "1940"],
        ["1946-01", "1945"],
        ["1940?", "1939~"],
        ["-0500", "-0600"],
    ])("reports %s to %s as backwards", (fromValue, toValue) => {
        expect(isDateRangeReversed(fromValue, toValue)).toBe(true);
    });

    it.each([
        ["1940-08-01", "2026-11-30"],
        ["1945", "1945"],
        ["1945-06", "1945"],
        ["1945", "1945-06"],
        ["-0600", "-0500"],
    ])("accepts %s to %s", (fromValue, toValue) => {
        expect(isDateRangeReversed(fromValue, toValue)).toBe(false);
    });

    it.each([
        ["194X", "1930"],
        ["1950/1960", "1940"],
        ["", "1940"],
        ["1950", ""],
        ["not a date", "1940"],
    ])(
        "does not judge %s to %s, which it cannot read",
        (fromValue, toValue) => {
            expect(isDateRangeReversed(fromValue, toValue)).toBe(false);
        },
    );
});
