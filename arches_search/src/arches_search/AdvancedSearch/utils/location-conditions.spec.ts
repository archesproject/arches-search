import { describe, expect, it } from "vitest";

import {
    ClauseSubjectTypeToken,
    LogicToken,
    QUANTIFIER_ANY,
    QUERY_BUILDER_ITEM_GROUP,
    QUERY_BUILDER_ITEM_RELATED_GROUP,
    QUERY_BUILDER_ITEM_ROW,
    SEARCH_MODEL_GEOMETRY,
} from "@/arches_search/AdvancedSearch/types.ts";
import {
    collectLocationConditions,
    locationConditionAreas,
} from "@/arches_search/AdvancedSearch/utils/location-conditions.ts";

import type { FeatureCollection } from "geojson";
import type {
    LiteralClause,
    QueryBuilderGroup,
    QueryBuilderItem,
    QueryBuilderLookups,
    QueryBuilderRow,
} from "@/arches_search/AdvancedSearch/types.ts";

const ITEM = "item";
const PLACE = "place";

const NODE_DATATYPES: Record<string, string> = {
    "item:location": "geojson-feature-collection",
    "item:name": "string",
    "place:coordinates": "geojson-feature-collection",
};

const LOOKUPS: QueryBuilderLookups = {
    getNodeDatatype: (graphSlug, nodeAlias) =>
        NODE_DATATYPES[`${graphSlug}:${nodeAlias}`],
    getOperatorArity: () => 1,
    getOperandComponent: () => undefined,
};

function area(longitude: number): FeatureCollection {
    return {
        type: "FeatureCollection",
        features: [
            {
                type: "Feature",
                properties: { buffer: 0 },
                geometry: { type: "Point", coordinates: [longitude, 40] },
            },
        ],
    };
}

function row(
    id: string,
    subject: Partial<LiteralClause["subject"]>,
    value: unknown,
    operator: string | null = "INTERSECTS",
): QueryBuilderRow {
    return {
        id,
        itemType: QUERY_BUILDER_ITEM_ROW,
        clause: {
            type: "LITERAL",
            quantifier: QUANTIFIER_ANY,
            subject: {
                type: ClauseSubjectTypeToken.NODE,
                graph_slug: "",
                node_alias: "",
                search_models: [],
                ...subject,
            },
            operator,
            operands: value === undefined ? [] : [{ type: "LITERAL", value }],
        },
    } as QueryBuilderRow;
}

function root(items: QueryBuilderItem[]): QueryBuilderGroup {
    return {
        id: "root",
        itemType: QUERY_BUILDER_ITEM_GROUP,
        graphSlug: ITEM,
        logic: LogicToken.AND,
        label: "",
        items,
    };
}

describe("collectLocationConditions", () => {
    it("finds finished location conditions at any depth, on related resources too", () => {
        const conditions = collectLocationConditions(
            root([
                row(
                    "on-item",
                    { graph_slug: ITEM, node_alias: "location" },
                    area(1),
                ),
                row("text", { graph_slug: ITEM, node_alias: "name" }, "pyrite"),
                {
                    id: "group",
                    itemType: QUERY_BUILDER_ITEM_GROUP,
                    graphSlug: ITEM,
                    logic: LogicToken.OR,
                    label: "",
                    items: [
                        row(
                            "anywhere",
                            {
                                type: ClauseSubjectTypeToken.SEARCH_MODELS,
                                search_models: [SEARCH_MODEL_GEOMETRY],
                            },
                            area(2),
                        ),
                    ],
                },
                {
                    id: "related",
                    itemType: QUERY_BUILDER_ITEM_RELATED_GROUP,
                    anchorGraphSlug: ITEM,
                    targetGraphSlug: PLACE,
                    relationship: {
                        path: {
                            type: ClauseSubjectTypeToken.NODE,
                            graph_slug: ITEM,
                            node_alias: "place",
                        },
                        is_inverse: false,
                        traversal_quantifier: QUANTIFIER_ANY,
                    },
                    logic: LogicToken.AND,
                    label: "",
                    items: [
                        row(
                            "on-place",
                            { graph_slug: PLACE, node_alias: "coordinates" },
                            area(3),
                        ),
                    ],
                },
            ]),
            LOOKUPS,
        );

        expect(
            conditions.map((condition) => [
                condition.rowId,
                condition.graphSlug,
                condition.nodeAlias,
            ]),
        ).toEqual([
            ["on-item", ITEM, "location"],
            ["anywhere", ITEM, null],
            ["on-place", PLACE, "coordinates"],
        ]);
    });

    it("leaves out location rows still being filled in", () => {
        const conditions = collectLocationConditions(
            root([
                row(
                    "no-operator",
                    { graph_slug: ITEM, node_alias: "location" },
                    area(1),
                    null,
                ),
                row(
                    "no-area",
                    { graph_slug: ITEM, node_alias: "location" },
                    undefined,
                ),
                row("no-field", { graph_slug: ITEM }, area(1)),
            ]),
            LOOKUPS,
        );

        expect(conditions).toEqual([]);
    });
});

describe("locationConditionAreas", () => {
    it("joins every area, each shape tagged with its row", () => {
        const areas = locationConditionAreas([
            {
                rowId: "a",
                graphSlug: ITEM,
                nodeAlias: "location",
                area: area(1),
            },
            {
                rowId: "b",
                graphSlug: PLACE,
                nodeAlias: "coordinates",
                area: area(2),
            },
        ]);

        expect(areas.type).toBe("FeatureCollection");
        expect(areas.features.map((feature) => feature.properties)).toEqual([
            { buffer: 0, rowId: "a" },
            { buffer: 0, rowId: "b" },
        ]);
    });
});
