import { describe, expect, it } from "vitest";

import { cleanDescription } from "@/arches_search/utils/resource-description.ts";

describe("cleanDescription", () => {
    it("keeps a real description, trimmed", () => {
        expect(cleanDescription("  A museum in London ")).toBe(
            "A museum in London",
        );
    });

    it("treats Arches' undefined stand-in as no description", () => {
        for (const missing of ["undefined", "Undefined", " UNDEFINED "]) {
            expect(cleanDescription(missing)).toBe("");
        }
    });

    it("treats a blank or absent description as none", () => {
        for (const missing of ["", "   ", null, undefined]) {
            expect(cleanDescription(missing)).toBe("");
        }
    });

    it("keeps a description that only mentions undefined", () => {
        expect(cleanDescription("Date undefined")).toBe("Date undefined");
    });

    it("reduces rich text to its words", () => {
        expect(
            cleanDescription(
                "<p>A&nbsp;collection&nbsp;of&nbsp;<strong>Kodak</strong> paper</p>",
            ),
        ).toBe("A collection of Kodak paper");
    });

    it("keeps words in separate blocks apart", () => {
        expect(
            cleanDescription("<p>First</p><p>Second</p>Third<br>Fourth"),
        ).toBe("First Second Third Fourth");
    });

    it("decodes entities and keeps text that only looks like markup", () => {
        expect(cleanDescription("Fish &amp; chips &lt;fried&gt;")).toBe(
            "Fish & chips <fried>",
        );
    });

    it("takes only text from markup, without running or loading anything", () => {
        expect(
            cleanDescription(
                '<img src=x onerror="alert(1)">Safe<script>x</script>',
            ),
        ).toBe("Safe");
    });

    it("treats rich text holding only the undefined stand-in as none", () => {
        expect(cleanDescription("<p>undefined</p>")).toBe("");
        expect(cleanDescription("<p>&nbsp;</p>")).toBe("");
    });
});
