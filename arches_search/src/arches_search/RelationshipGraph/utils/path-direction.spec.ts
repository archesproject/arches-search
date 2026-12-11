import { describe, expect, it } from "vitest";

import {
    REVERSED_CLASS,
    toEdgeElement,
} from "@/arches_search/RelationshipGraph/utils/graph-elements.ts";
import { findReversedPathEdgeIds } from "@/arches_search/RelationshipGraph/utils/path-direction.ts";

import type { GraphEdge } from "@/arches_search/RelationshipGraph/types.ts";

function edge(
    id: string,
    source: string,
    target: string,
    onPath = true,
): GraphEdge {
    return {
        id,
        source,
        target,
        relationship_type_id: "",
        relationship_type_label: "",
        inverse_relationship_type_id: "",
        inverse_relationship_type_label: "",
        notes: "",
        on_path: onPath,
    } as GraphEdge;
}

describe("findReversedPathEdgeIds", () => {
    it("reverses nothing on a path recorded from start to end", () => {
        const edges = [edge("ab", "a", "b"), edge("bc", "b", "c")];
        expect(findReversedPathEdgeIds(edges, "a")).toEqual(new Set());
    });

    it("reverses the edges recorded against the path", () => {
        // a <- m -> c, as with two resources related from a third
        const edges = [edge("ma", "m", "a"), edge("mc", "m", "c")];
        expect(findReversedPathEdgeIds(edges, "a")).toEqual(new Set(["ma"]));
        expect(findReversedPathEdgeIds(edges, "c")).toEqual(new Set(["mc"]));
    });

    it("points every one of several shortest paths away from the start", () => {
        // a - x - c and a - y - c, recorded every which way
        const edges = [
            edge("xa", "x", "a"),
            edge("xc", "x", "c"),
            edge("ay", "a", "y"),
            edge("cy", "c", "y"),
        ];
        expect(findReversedPathEdgeIds(edges, "a")).toEqual(
            new Set(["xa", "cy"]),
        );
    });

    it("leaves edges that are not on the path alone", () => {
        const edges = [edge("ab", "a", "b"), edge("za", "z", "a", false)];
        expect(findReversedPathEdgeIds(edges, "a")).toEqual(new Set());
    });

    it("reverses nothing when the start is not on the path", () => {
        const edges = [edge("ba", "b", "a")];
        expect(findReversedPathEdgeIds(edges, "elsewhere")).toEqual(new Set());
    });
});

describe("toEdgeElement", () => {
    it("marks a reversed path edge", () => {
        const classes = String(
            toEdgeElement(edge("ba", "b", "a"), true, true).classes,
        );
        expect(classes.split(" ")).toContain(REVERSED_CLASS);
    });

    it("does not mark an edge off the path, even if asked to", () => {
        const classes = String(
            toEdgeElement(edge("ba", "b", "a", false), true, true).classes,
        );
        expect(classes.split(" ")).not.toContain(REVERSED_CLASS);
    });

    it("keeps the recorded source and target", () => {
        const element = toEdgeElement(edge("ba", "b", "a"), true, true);
        expect(element.data.source).toBe("b");
        expect(element.data.target).toBe("a");
    });
});
