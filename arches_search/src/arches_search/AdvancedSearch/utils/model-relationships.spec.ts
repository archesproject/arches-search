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
import type { ModelLink } from "@/arches_search/AdvancedSearch/utils/model-relationships.ts";

const ITEM_ID = "item-graph";
const PLACE_ID = "place-graph";
const PERSON_ID = "person-graph";

const ITEM = { graph_id: ITEM_ID, slug: "item" };
const PLACE = { graph_id: PLACE_ID, slug: "place" };

function linkNode(
    id: string,
    graphId: string,
    label: string,
    {
        children = [],
        datatype = "resource-instance",
        isInverse = false,
    }: {
        children?: RelatableNodeOption[];
        datatype?: string;
        isInverse?: boolean;
    } = {},
): RelatableNodeOption {
    return {
        key: id,
        label,
        children,
        data: {
            id,
            graph_id: graphId,
            alias: `${id}_alias`,
            name: label,
            description: "",
            datatype,
            is_inverse: isInverse,
        },
    };
}

function graphOption(
    graph: { graph_id: string; slug: string },
    children: RelatableNodeOption[],
): RelatableGraphOption {
    return {
        key: `graph:${graph.graph_id}`,
        label: graph.slug,
        children,
        data: { graph_id: graph.graph_id, slug: graph.slug, name: graph.slug },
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

function link(
    overrides: Partial<ModelLink> & Pick<ModelLink, "nodeId" | "label">,
): ModelLink {
    return {
        nodeGraphSlug: "item",
        nodeAlias: `${overrides.nodeId}_alias`,
        isInverse: false,
        sourceGraphId: ITEM_ID,
        targetGraphId: PERSON_ID,
        relatedGraphId: PERSON_ID,
        relatedGraphSlug: "person",
        ...overrides,
    };
}

describe("collectModelLinks", () => {
    it("keeps what a Relationship filter needs for each field, in its direction", () => {
        const links = collectModelLinks(ITEM_ID, PLACE, [
            graphOption(ITEM, [
                linkNode("location-group", ITEM_ID, "Location", {
                    datatype: "semantic",
                    children: [
                        linkNode(
                            "current-location",
                            ITEM_ID,
                            "Current Location",
                        ),
                    ],
                }),
            ]),
            graphOption(PLACE, [
                linkNode("held-items", PLACE_ID, "Items Held", {
                    isInverse: true,
                }),
            ]),
        ]);

        expect(links).toEqual([
            {
                nodeId: "current-location",
                label: "Current Location",
                nodeGraphSlug: "item",
                nodeAlias: "current-location_alias",
                isInverse: false,
                sourceGraphId: ITEM_ID,
                targetGraphId: PLACE_ID,
                relatedGraphId: PLACE_ID,
                relatedGraphSlug: "place",
            },
            {
                nodeId: "held-items",
                label: "Items Held",
                nodeGraphSlug: "place",
                nodeAlias: "held-items_alias",
                isInverse: true,
                sourceGraphId: PLACE_ID,
                targetGraphId: ITEM_ID,
                relatedGraphId: PLACE_ID,
                relatedGraphSlug: "place",
            },
        ]);
    });

    it("reads a self link both ways, from its outer and inner copies", () => {
        const outer = graphOption(ITEM, [
            linkNode("part-of", ITEM_ID, "Part Of"),
        ]);
        const inner = graphOption(ITEM, [
            linkNode("part-of", ITEM_ID, "Part Of", { isInverse: true }),
        ]);

        const links = collectModelLinks(ITEM_ID, ITEM, [outer, inner]);

        expect(
            links.map((selfLink) => [selfLink.nodeId, selfLink.isInverse]),
        ).toEqual([
            ["part-of", false],
            ["part-of", true],
        ]);
        expect(links[1]).toMatchObject({
            nodeGraphSlug: "item",
            nodeAlias: "part-of_alias",
            relatedGraphSlug: "item",
        });
    });
});

describe("summarizeModelLinks", () => {
    it("groups fields by direction and model, keeping each field once", () => {
        const summaries = summarizeModelLinks([
            link({ nodeId: "a", label: "Collector" }),
            link({ nodeId: "b", label: "Donor" }),
            link({ nodeId: "b", label: "Donor" }),
            link({
                nodeId: "c",
                label: "Collected Items",
                nodeGraphSlug: "person",
                isInverse: true,
                sourceGraphId: PERSON_ID,
                targetGraphId: ITEM_ID,
            }),
        ]);

        expect(
            summaries.map((summary) => [
                summary.id,
                summary.isOutgoing,
                summary.relatedGraphSlug,
                summary.fields.map((field) => field.label),
            ]),
        ).toEqual([
            [`out:${PERSON_ID}`, true, "person", ["Collector", "Donor"]],
            [`in:${PERSON_ID}`, false, "person", ["Collected Items"]],
        ]);
    });

    it("keeps two fields that share a label apart", () => {
        const [summary] = summarizeModelLinks([
            link({ nodeId: "a", label: "Related" }),
            link({ nodeId: "b", label: "Related" }),
        ]);

        expect(summary.fields.map((field) => field.nodeAlias)).toEqual([
            "a_alias",
            "b_alias",
        ]);
    });

    it("lists a self link as two rows, one each way", () => {
        const summaries = summarizeModelLinks([
            link({
                nodeId: "part-of",
                label: "Part Of",
                targetGraphId: ITEM_ID,
                relatedGraphId: ITEM_ID,
                relatedGraphSlug: "item",
            }),
            link({
                nodeId: "part-of",
                label: "Part Of",
                isInverse: true,
                targetGraphId: ITEM_ID,
                relatedGraphId: ITEM_ID,
                relatedGraphSlug: "item",
            }),
        ]);

        expect(
            summaries.map((summary) => [summary.id, summary.isOutgoing]),
        ).toEqual([
            [`out:${ITEM_ID}`, true],
            [`in:${ITEM_ID}`, false],
        ]);
    });
});

describe("buildModelRelationshipDiagram", () => {
    it("draws the chosen model as the seed and only linked models", () => {
        const diagram = buildModelRelationshipDiagram(
            graph(ITEM_ID, "Item"),
            [graph(PLACE_ID, "Place"), graph(PERSON_ID, "Person")],
            [
                link({
                    nodeId: "current-location",
                    label: "Current Location",
                    targetGraphId: PLACE_ID,
                    relatedGraphId: PLACE_ID,
                    relatedGraphSlug: "place",
                }),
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

    it("draws a self link once and counts its field once", () => {
        const selfLink = {
            nodeId: "part-of",
            label: "Part Of",
            targetGraphId: ITEM_ID,
            relatedGraphId: ITEM_ID,
            relatedGraphSlug: "item",
        };
        const diagram = buildModelRelationshipDiagram(
            graph(ITEM_ID, "Item"),
            [graph(ITEM_ID, "Item")],
            [link(selfLink), link({ ...selfLink, isInverse: true })],
        );

        expect(diagram.edges).toHaveLength(1);
        expect(diagram.links).toHaveLength(2);
        expect(diagram.nodes[0].related_count).toBe(1);
    });
});
