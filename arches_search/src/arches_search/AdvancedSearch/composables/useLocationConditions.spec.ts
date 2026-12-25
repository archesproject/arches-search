import { defineComponent, h, ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import { useLocationConditions } from "@/arches_search/AdvancedSearch/composables/useLocationConditions.ts";
import {
    ClauseSubjectTypeToken,
    LogicToken,
    QUANTIFIER_ANY,
    QUERY_BUILDER_ITEM_GROUP,
    QUERY_BUILDER_ITEM_ROW,
    SEARCH_MODEL_GEOMETRY,
} from "@/arches_search/AdvancedSearch/types.ts";

import type {
    GraphModel,
    Node,
    QueryBuilderGroup,
    QueryBuilderRow,
} from "@/arches_search/AdvancedSearch/types.ts";
import type { LabeledLocationCondition } from "@/arches_search/AdvancedSearch/composables/useLocationConditions.ts";

const AREA = {
    type: "FeatureCollection",
    features: [
        {
            type: "Feature",
            properties: {},
            geometry: { type: "Point", coordinates: [-117, 39] },
        },
    ],
};

function geoRow(
    id: string,
    subject: Partial<QueryBuilderRow["clause"]["subject"]>,
): QueryBuilderRow {
    return {
        id,
        itemType: QUERY_BUILDER_ITEM_ROW,
        clause: {
            type: "LITERAL",
            quantifier: QUANTIFIER_ANY,
            subject: {
                type: ClauseSubjectTypeToken.NODE,
                graph_slug: "place",
                node_alias: "",
                search_models: [],
                ...subject,
            },
            operator: "INTERSECTS",
            operands: [{ type: "LITERAL", value: AREA }],
        },
    } as QueryBuilderRow;
}

const ROOT: QueryBuilderGroup = {
    id: "root",
    itemType: QUERY_BUILDER_ITEM_GROUP,
    graphSlug: "place",
    logic: LogicToken.AND,
    label: "",
    items: [
        geoRow("coordinates-row", { node_alias: "coordinates" }),
        geoRow("anywhere-row", {
            type: ClauseSubjectTypeToken.SEARCH_MODELS,
            search_models: [SEARCH_MODEL_GEOMETRY],
        }),
    ],
};

vi.mock("vue3-gettext", () => ({
    useGettext: () => ({
        $gettext: (text: string, values: Record<string, string> = {}) =>
            text.replace(/%\{(\w+)\}/g, (_, key: string) => values[key] ?? ""),
    }),
}));

vi.mock(
    "@/arches_search/AdvancedSearch/composables/useQueryBuilder.ts",
    () => ({
        useQueryBuilder: () => ({
            root: ref(ROOT),
            lookups: {
                getNodeDatatype: (_graphSlug: string, nodeAlias: string) =>
                    nodeAlias === "coordinates"
                        ? "geojson-feature-collection"
                        : undefined,
                getOperatorArity: () => 1,
                getOperandComponent: () => undefined,
            },
        }),
    }),
);

// A card heading listed beside its top node shares the top node's alias
const PLACE_NODES = [
    {
        alias: "coordinates",
        name: "Geospatial Definition",
        card_x_node_x_widget_label: "Geospatial Definition",
        selectable: false,
    },
    {
        alias: "coordinates",
        name: "coordinates",
        card_x_node_x_widget_label: "Coordinates",
    },
] as Node[];

async function useInComponent(
    getNodesForGraphId: (graphId: string) => Promise<Node[]>,
): Promise<LabeledLocationCondition[]> {
    let conditions: LabeledLocationCondition[] = [];
    const Probe = defineComponent({
        setup() {
            const result = useLocationConditions();
            return () => {
                conditions = result.conditions.value;
                return h("div");
            };
        },
    });
    mount(Probe, {
        global: {
            provide: {
                graphs: ref([
                    { graphid: "place-id", slug: "place", name: "Place " },
                ] as GraphModel[]),
                getNodesForGraphId,
            },
        },
    });
    await flushPromises();
    return conditions;
}

describe("useLocationConditions", () => {
    it("names each condition by its model and the field the user picked", async () => {
        const conditions = await useInComponent(async () => PLACE_NODES);

        expect(conditions.map((condition) => condition.label)).toEqual([
            "Place: Coordinates",
            "Place: any location",
        ]);
    });

    it("falls back to the field's alias when its name cannot be loaded", async () => {
        const conditions = await useInComponent(async () => {
            throw new Error("offline");
        });

        expect(conditions[0].label).toBe("Place: coordinates");
    });
});
