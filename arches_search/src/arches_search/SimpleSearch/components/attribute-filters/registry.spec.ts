import { describe, expect, it, vi } from "vitest";

import { recordControlledListSize } from "@/arches_search/SimpleSearch/components/attribute-filters/controlled-list-sizes.ts";
import {
    buildAttributeFilterQuery,
    formatAttributeFilterValue,
    parseAttributeFilterValue,
} from "@/arches_search/SimpleSearch/components/attribute-filters/registry.ts";

import type { ReferenceSelectNodeValue } from "@/arches_controlled_lists/datatypes/reference-select/types.ts";
import type { NodeFilterConfigNode } from "@/arches_search/SimpleSearch/types.ts";

vi.mock("@/arches_vue_components/application", () => ({
    generateArchesURL: (name: string) => `/${name}`,
}));
vi.mock("arches", () => ({
    default: {
        activeLanguage: "en",
        languages: [{ code: "en", isdefault: true }],
    },
}));

function interpolate(text: string, values: Record<string, string> = {}) {
    return text.replace(/%\{(\w+)\}/g, (_match, key: string) => values[key]);
}

const GRAPH_SLUG = "reference_and_sample_collection_item";

function referenceValue(
    label: string,
    listId = "materials",
): ReferenceSelectNodeValue {
    return {
        list_id: listId,
        uri: `http://example.org/${label}`,
        labels: [
            {
                id: `${label}-label`,
                language_id: "en",
                list_item_id: `${label}-item`,
                value: label,
                valuetype_id: "prefLabel",
            },
        ],
    };
}

const GLASS = referenceValue("glass");
const WOOD = referenceValue("wood");

const REFERENCE_NODE: NodeFilterConfigNode = {
    node_id: "node-id",
    node_alias: "material",
    nodegroup_id: "nodegroup-id",
    label: "Material",
    datatype: "reference",
    config: null,
    sortorder: 0,
    filterable: true,
    sortable: false,
};

describe("attribute filter values", () => {
    it("saves reference selections as list items and restores them", () => {
        const query = buildAttributeFilterQuery(
            REFERENCE_NODE,
            [GLASS, WOOD],
            GRAPH_SLUG,
        );
        if (!query) {
            throw new Error("Expected the selection to build a query.");
        }

        expect(query.clauses[0].operands[0].value).toEqual([GLASS, WOOD]);
        expect(parseAttributeFilterValue(REFERENCE_NODE, query)).toEqual([
            GLASS,
            WOOD,
        ]);
        expect(
            formatAttributeFilterValue(
                REFERENCE_NODE,
                [GLASS, WOOD],
                interpolate,
            ),
        ).toBe("glass, wood");
    });
});

describe("reference filter chip text", () => {
    function colors(listId: string, count: number): ReferenceSelectNodeValue[] {
        return ["red", "green", "blue", "cyan", "teal"]
            .slice(0, count)
            .map((label) => referenceValue(label, listId));
    }

    function chipText(value: unknown): string {
        return formatAttributeFilterValue(REFERENCE_NODE, value, interpolate);
    }

    it("names up to three items", () => {
        expect(chipText(colors("names", 3))).toBe("red, green, blue");
    });

    it("says all are selected when every item in the list is", () => {
        recordControlledListSize("all", 5);
        expect(chipText(colors("all", 5))).toBe("all 5 selected");
    });

    it("counts against the list's size when only some are selected", () => {
        recordControlledListSize("some", 5);
        expect(chipText(colors("some", 4))).toBe("4 of 5 selected");
    });

    it("counts alone before the list's size is known", () => {
        expect(chipText(colors("unloaded", 4))).toBe("4 selected");
    });

    it("counts a saved search's labels alone", () => {
        expect(chipText(["a", "b", "c", "d"])).toBe("4 selected");
    });
});
