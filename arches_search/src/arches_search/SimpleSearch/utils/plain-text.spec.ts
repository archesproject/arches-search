import { describe, expect, it } from "vitest";

import { toPlainText } from "@/arches_search/SimpleSearch/utils/plain-text.ts";

describe("toPlainText", () => {
    it("returns text without markup unchanged", () => {
        expect(toPlainText("DRW Albite")).toBe("DRW Albite");
    });

    it("strips tags and decodes non-breaking spaces", () => {
        expect(toPlainText("<p>DRW&nbsp;creation&nbsp;note</p>")).toBe(
            "DRW creation note",
        );
    });

    it("separates block elements with a space", () => {
        expect(toPlainText("<p>First</p><p>Second<br>line</p>")).toBe(
            "First Second line",
        );
    });

    it("decodes entities", () => {
        expect(toPlainText("Salt &amp; pepper")).toBe("Salt & pepper");
    });

    it("keeps a lone angle bracket that is not markup", () => {
        expect(toPlainText("depth < 5 cm")).toBe("depth < 5 cm");
    });
});
