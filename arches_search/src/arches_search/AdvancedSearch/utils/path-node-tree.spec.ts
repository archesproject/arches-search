import { describe, expect, it } from "vitest";

import {
    NODE_TYPE_DATE,
    NODE_TYPE_OTHER,
    NODE_TYPE_REFERENCE,
    NODE_TYPE_TEXT,
    buildTree,
    collectKeys,
    countNodeTypes,
    filterTreeByNodeTypes,
    getNodeType,
    mergeSingleNodeSubCards,
} from "@/arches_search/AdvancedSearch/utils/path-node-tree.ts";

import type {
    NodeSummary,
    PathNode,
} from "@/arches_search/AdvancedSearch/utils/path-node-tree.ts";

const GRAPH_SLUG = "sample";

function makeSummary(
    id: string,
    label: string,
    datatype: string,
    parentId: string | null = null,
    sortorder = 0,
): NodeSummary {
    return {
        id,
        alias: id,
        name: label,
        datatype,
        sortorder,
        card_x_node_x_widget_label: label,
        semantic_parent_id: parentId,
        graph_slug: GRAPH_SLUG,
        selectable: datatype !== "semantic",
    };
}

function labels(nodes: PathNode[]): unknown[] {
    return nodes.map((node) => {
        return node.children.length > 0
            ? [node.label, labels(node.children)]
            : node.label;
    });
}

describe("getNodeType", () => {
    it("groups datatypes that share an icon in modular reports", () => {
        expect(getNodeType("string")).toBe(NODE_TYPE_TEXT);
        expect(getNodeType("non-localized-string")).toBe(NODE_TYPE_TEXT);
        expect(getNodeType("concept-list")).toBe(NODE_TYPE_REFERENCE);
        expect(getNodeType("edtf")).toBe(NODE_TYPE_DATE);
    });

    it("falls back to other for unknown datatypes", () => {
        expect(getNodeType("plugin-datatype")).toBe(NODE_TYPE_OTHER);
    });
});

describe("buildTree", () => {
    it("nests by semantic parent, sorts, and prunes empty groups", () => {
        const tree = buildTree([
            makeSummary("b", "Bravo", "string", null, 2),
            makeSummary("a", "Alpha card", "semantic", null, 1),
            makeSummary("a1", "Alpha", "string", "a"),
            makeSummary("a2", "Another", "number", "a"),
            makeSummary("empty", "Empty card", "semantic", null, 3),
        ]);

        expect(labels(tree)).toEqual([
            ["Alpha card", ["Alpha", "Another"]],
            "Bravo",
        ]);
    });

    it("merges a sub-card that holds one node into that node", () => {
        const tree = buildTree([
            makeSummary("mix", "Mixture", "semantic"),
            makeSummary("stmt", "Mixture Statement", "semantic", "mix", 1),
            makeSummary("stmt1", "Mixture Statement", "string", "stmt"),
            makeSummary("part", "Part", "reference", "mix", 2),
        ]);

        expect(labels(tree)).toEqual([
            ["Mixture", ["Mixture Statement", "Part"]],
        ]);
        expect(tree[0]!.children[0]!.selectable).toBe(true);
    });
});

describe("mergeSingleNodeSubCards", () => {
    it("keeps top-level cards even when they hold one node", () => {
        const tree = buildTree([
            makeSummary("name", "Name", "semantic"),
            makeSummary("name1", "Name", "string", "name"),
        ]);

        expect(labels(mergeSingleNodeSubCards(tree))).toEqual([
            ["Name", ["Name"]],
        ]);
    });

    it("keeps sub-cards with more than one node", () => {
        const tree = buildTree([
            makeSummary("top", "Top", "semantic"),
            makeSummary("sub", "Sub", "semantic", "top"),
            makeSummary("one", "One", "string", "sub", 1),
            makeSummary("two", "Two", "string", "sub", 2),
        ]);

        expect(labels(tree)).toEqual([["Top", [["Sub", ["One", "Two"]]]]]);
    });
});

describe("countNodeTypes", () => {
    it("counts only pickable nodes", () => {
        const tree = buildTree([
            makeSummary("card", "Card", "semantic"),
            makeSummary("t1", "T1", "string", "card"),
            makeSummary("t2", "T2", "non-localized-string", "card"),
            makeSummary("r1", "R1", "reference", "card"),
        ]);

        expect(countNodeTypes(tree)).toEqual({
            [NODE_TYPE_TEXT]: 2,
            [NODE_TYPE_REFERENCE]: 1,
        });
    });
});

describe("filterTreeByNodeTypes", () => {
    const tree = buildTree([
        makeSummary("card", "Card", "semantic"),
        makeSummary("t1", "T1", "string", "card", 1),
        makeSummary("r1", "R1", "reference", "card", 2),
        makeSummary("other", "Other card", "semantic"),
        makeSummary("d1", "D1", "edtf", "other"),
    ]);

    it("returns the tree unchanged when no type is selected", () => {
        expect(filterTreeByNodeTypes(tree, new Set())).toBe(tree);
    });

    it("keeps matching nodes and the groups above them", () => {
        const filtered = filterTreeByNodeTypes(tree, new Set([NODE_TYPE_TEXT]));
        expect(labels(filtered)).toEqual([["Card", ["T1"]]]);
    });

    it("always keeps the selected node", () => {
        const filtered = filterTreeByNodeTypes(
            tree,
            new Set([NODE_TYPE_TEXT]),
            new Set([`${GRAPH_SLUG}:d1`]),
        );
        expect(labels(filtered)).toEqual([
            ["Card", ["T1"]],
            ["Other card", ["D1"]],
        ]);
    });

    it("dims a pickable parent kept only for its children", () => {
        const relationshipTree = buildTree([
            makeSummary("rel", "Related item", "resource-instance"),
            makeSummary("child", "Child date", "date", "rel"),
        ]);
        const filtered = filterTreeByNodeTypes(
            relationshipTree,
            new Set([NODE_TYPE_DATE]),
        );
        expect(filtered[0]!.dimmed).toBe(true);
        expect(filtered[0]!.children[0]!.dimmed).toBeUndefined();
    });
});

describe("collectKeys", () => {
    it("returns every key in the tree", () => {
        const tree = buildTree([
            makeSummary("card", "Card", "semantic"),
            makeSummary("t1", "T1", "string", "card"),
        ]);
        expect(collectKeys(tree)).toEqual({
            [`${GRAPH_SLUG}:card`]: true,
            [`${GRAPH_SLUG}:t1`]: true,
        });
    });
});
