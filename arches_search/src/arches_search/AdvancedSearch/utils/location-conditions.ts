import {
    QUERY_BUILDER_ITEM_GROUP,
    QUERY_BUILDER_ITEM_RELATED_GROUP,
    QUERY_BUILDER_ITEM_ROW,
} from "@/arches_search/AdvancedSearch/types.ts";
import {
    getClauseDatatype,
    isClauseComplete,
    isFeatureCollection,
} from "@/arches_search/AdvancedSearch/utils/query-builder.ts";

import type { Feature, FeatureCollection } from "geojson";
import type {
    QueryBuilderGroup,
    QueryBuilderItem,
    QueryBuilderLookups,
} from "@/arches_search/AdvancedSearch/types.ts";

const DATATYPE_GEOJSON = "geojson-feature-collection";

// A condition that limits where the query looks: the row to edit it in, the
// field it reads (null for "any location") and the area it compares against
export interface LocationCondition {
    rowId: string;
    graphSlug: string;
    nodeAlias: string | null;
    area: FeatureCollection;
}

// Every finished location condition in the query, at any depth, including
// those on related records. Rows still being filled in are left out, as they
// are from the search.
export function collectLocationConditions(
    root: QueryBuilderGroup,
    lookups: QueryBuilderLookups,
): LocationCondition[] {
    const conditions: LocationCondition[] = [];

    function visit(
        items: QueryBuilderItem[],
        containerGraphSlug: string,
    ): void {
        for (const item of items) {
            if (item.itemType === QUERY_BUILDER_ITEM_ROW) {
                const { clause } = item;
                const area = clause.operands[0]?.value;
                if (
                    getClauseDatatype(clause, lookups) === DATATYPE_GEOJSON &&
                    isClauseComplete(clause, lookups) &&
                    isFeatureCollection(area)
                ) {
                    conditions.push({
                        rowId: item.id,
                        graphSlug:
                            clause.subject.graph_slug || containerGraphSlug,
                        nodeAlias: clause.subject.node_alias || null,
                        area,
                    });
                }
            } else if (item.itemType === QUERY_BUILDER_ITEM_GROUP) {
                visit(item.items, item.graphSlug);
            } else if (item.itemType === QUERY_BUILDER_ITEM_RELATED_GROUP) {
                visit(item.items, item.targetGraphSlug);
            }
        }
    }

    visit(root.items, root.graphSlug);
    return conditions;
}

// The areas of all conditions as one collection, each shape tagged with the
// row it came from, for drawing them read-only on the results map
export function locationConditionAreas(
    conditions: LocationCondition[],
): FeatureCollection {
    const features: Feature[] = conditions.flatMap((condition) =>
        condition.area.features.map((feature) => ({
            ...feature,
            properties: { ...feature.properties, rowId: condition.rowId },
        })),
    );
    return { type: "FeatureCollection", features };
}
