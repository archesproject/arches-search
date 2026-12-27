import { describe, expect, it } from "vitest";

import {
    CLAUSE_TYPE_LITERAL,
    ClauseSubjectTypeToken,
    GraphScopeToken,
    LogicToken,
    OPERAND_TYPE_LITERAL,
    QUANTIFIER_ANY,
} from "@/arches_search/AdvancedSearch/types.ts";
import { collectAdvancedQueryAreas } from "@/arches_search/SimpleSearch/utils/advanced-query-areas.ts";

import type { Feature } from "geojson";
import type {
    GroupPayload,
    LiteralClause,
} from "@/arches_search/AdvancedSearch/types.ts";

const GRAPH_SLUG = "place";

function buildArea(longitude: number): Feature {
    return {
        type: "Feature",
        properties: {},
        geometry: {
            type: "Polygon",
            coordinates: [
                [
                    [longitude, 0],
                    [longitude + 1, 0],
                    [longitude + 1, 1],
                    [longitude, 0],
                ],
            ],
        },
    };
}

function buildClause(value: unknown): LiteralClause {
    return {
        type: CLAUSE_TYPE_LITERAL,
        quantifier: QUANTIFIER_ANY,
        subject: {
            type: ClauseSubjectTypeToken.NODE,
            graph_slug: GRAPH_SLUG,
            node_alias: "geometry",
            search_models: [],
        },
        operator: "INTERSECTS",
        operands: [{ type: OPERAND_TYPE_LITERAL, value }],
    };
}

function buildGroup(
    clauses: LiteralClause[],
    groups: GroupPayload[] = [],
): GroupPayload {
    return {
        graph_slug: GRAPH_SLUG,
        scope: GraphScopeToken.RESOURCE,
        logic: LogicToken.AND,
        clauses,
        groups,
        aggregations: [],
        relationship: null,
    };
}

describe("collectAdvancedQueryAreas", () => {
    it("returns null without a query", () => {
        expect(collectAdvancedQueryAreas(null)).toBeNull();
    });

    it("returns null when no clause compares against an area", () => {
        const query = buildGroup([buildClause("pyrite")]);

        expect(collectAdvancedQueryAreas(query)).toBeNull();
    });

    it("collects the areas of clauses at every depth", () => {
        const topArea = buildArea(0);
        const nestedArea = buildArea(5);
        const query = buildGroup(
            [
                buildClause({ type: "FeatureCollection", features: [topArea] }),
                buildClause("pyrite"),
            ],
            [
                buildGroup([
                    buildClause({
                        type: "FeatureCollection",
                        features: [nestedArea],
                    }),
                ]),
            ],
        );

        expect(collectAdvancedQueryAreas(query)).toEqual({
            type: "FeatureCollection",
            features: [topArea, nestedArea],
        });
    });
});
