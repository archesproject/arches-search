import { describe, expect, it } from "vitest";

import {
    buildModelRelationshipDiagram,
    collectModelLinks,
    summarizeModelLinks,
} from "@/arches_search/AdvancedSearch/utils/model-relationships.ts";

import type {
    GraphModel,
    RelatableGraphOption,
    RelatableNodeOption,
} from "@/arches_search/AdvancedSearch/types.ts";

const ITEM_ID = "item-graph";
const PLACE_ID = "place-graph";
const PERSON_ID = "person-graph";

function linkNode(
    id: string,
    graphId: string,
    label: string,
    children: RelatableNodeOption[] = [],
    datatype = "resource-instance",
): RelatableNodeOption {
    return {
        key: id,
        label,
        children,
        data: {
            id,
            graph_id: graphId,
            alias: id,
            name: label,
            description: "",
            datatype,
            is_inverse: false,
        },
    };
}

function graphOption(
    graphId: string,
    children: RelatableNodeOption[],
): RelatableGraphOption {
    return {
        key: `graph:${graphId}`,
        label: graphId,
        children,
        data: { graph_id: graphId, slug: graphId, name: graphId },
    };
}

function graph(graphid: string, name: string): GraphModel {
    return {
        graphid,
        name,
        slug: graphid,
        color: null,
        iconclass: "",
    } as GraphModel;
}

describe("collectModelLinks", () => {
    it("points the chosen model's fields out and the other model's in", () => {
        const links = collectModelLinks(ITEM_ID, PLACE_ID, [
            graphOption(ITEM_ID, [
                linkNode(
                    "location-group",
                    ITEM_ID,
                    "Location",
                    [linkNode("current-location", ITEM_ID, "Current Location")],
                    "semantic",
                ),
            ]),
            graphOption(PLACE_ID, [
                linkNode("held-items", PLACE_ID, "Items Held"),
            ]),
        ]);

        expect(links).toEqual([
            {
                nodeId: "current-location",
                sourceGraphId: ITEM_ID,
                targetGraphId: PLACE_ID,
                label: "Current Location",
            },
            {
                nodeId: "held-items",
                sourceGraphId: PLACE_ID,
                targetGraphId: ITEM_ID,
                label: "Items Held",
            },
        ]);
    });

    it("reads only the first copy of a self link", () => {
        const outer = graphOption(ITEM_ID, [
            linkNode("part-of", ITEM_ID, "Part Of"),
        ]);
        const inner = graphOption(ITEM_ID, [
            linkNode("part-of", ITEM_ID, "Part Of"),
        ]);

        expect(collectModelLinks(ITEM_ID, ITEM_ID, [outer, inner])).toEqual([
            {
                nodeId: "part-of",
                sourceGraphId: ITEM_ID,
                targetGraphId: ITEM_ID,
                label: "Part Of",
            },
        ]);
    });
});

describe("summarizeModelLinks", () => {
    it("merges fields that point the same way between the same models", () => {
        const summaries = summarizeModelLinks([
            {
                nodeId: "a",
                sourceGraphId: ITEM_ID,
                targetGraphId: PERSON_ID,
                label: "Collector",
            },
            {
                nodeId: "b",
                sourceGraphId: ITEM_ID,
                targetGraphId: PERSON_ID,
                label: "Donor",
            },
            {
                nodeId: "c",
                sourceGraphId: PERSON_ID,
                targetGraphId: ITEM_ID,
                label: "Collected Items",
            },
        ]);

        expect(summaries.map((summary) => summary.fieldLabels)).toEqual([
            ["Collector", "Donor"],
            ["Collected Items"],
        ]);
    });
});

describe("buildModelRelationshipDiagram", () => {
    it("draws the chosen model as the seed and only linked models", () => {
        const diagram = buildModelRelationshipDiagram(
            graph(ITEM_ID, "Item"),
            [graph(PLACE_ID, "Place"), graph(PERSON_ID, "Person")],
            [
                {
                    nodeId: "current-location",
                    sourceGraphId: ITEM_ID,
                    targetGraphId: PLACE_ID,
                    label: "Current Location",
                },
            ],
        );

        expect(diagram.nodes.map((node) => [node.name, node.is_seed])).toEqual([
            ["Item", true],
            ["Place", false],
        ]);
        expect(diagram.edges).toHaveLength(1);
        expect(diagram.edges[0]).toMatchObject({
            source: ITEM_ID,
            target: PLACE_ID,
            relationship_type_label: "Current Location",
        });
    });
});
