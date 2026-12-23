import { describe, expect, it } from "vitest";

import {
    addressLines,
    hasFooterContent,
    isRouteLink,
    nonEmptyColumns,
} from "@/arches_search/SearchLanding/landing-footer-utils.ts";
import { useLandingFooter } from "@/arches_search/SearchLanding/landing-footer.ts";

describe("useLandingFooter (arches-search default)", () => {
    it("has no footer, so a site only gets one by overriding the file", () => {
        expect(useLandingFooter()).toBeNull();
    });
});

describe("hasFooterContent", () => {
    it("is false for no footer", () => {
        expect(hasFooterContent(null)).toBe(false);
        expect(hasFooterContent(undefined)).toBe(false);
    });

    it("is false without an organization name or any link", () => {
        expect(hasFooterContent({})).toBe(false);
        expect(
            hasFooterContent({
                organization: { name: " " },
                columns: [{ heading: "Help", links: [] }],
            }),
        ).toBe(false);
    });

    it("is true with an organization name", () => {
        expect(hasFooterContent({ organization: { name: "Institute" } })).toBe(
            true,
        );
    });

    it("is true with a column that has links", () => {
        expect(
            hasFooterContent({
                columns: [
                    {
                        heading: "Help",
                        links: [{ label: "Contact", url: "/c" }],
                    },
                ],
            }),
        ).toBe(true);
    });
});

describe("nonEmptyColumns", () => {
    it("drops columns without a heading or without links", () => {
        const link = { label: "Contact", url: "/contact" };
        expect(
            nonEmptyColumns([
                { heading: "Help", links: [link] },
                { heading: "", links: [link] },
                { heading: "Empty", links: [] },
            ]).map((column) => column.heading),
        ).toEqual(["Help"]);
        expect(nonEmptyColumns(undefined)).toEqual([]);
    });
});

describe("isRouteLink", () => {
    it("tells route links from URL links", () => {
        expect(
            isRouteLink({ label: "Search", routeName: "simple-search" }),
        ).toBe(true);
        expect(isRouteLink({ label: "Privacy", url: "/privacy" })).toBe(false);
    });
});

describe("addressLines", () => {
    it("splits on line breaks and drops blank lines", () => {
        expect(addressLines(" 1 Example Street \n\n Example City ")).toEqual([
            "1 Example Street",
            "Example City",
        ]);
        expect(addressLines(null)).toEqual([]);
    });
});
