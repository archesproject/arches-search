import { isFeatureCollection } from "@/arches_search/AdvancedSearch/utils/query-builder.ts";

import type { Feature, FeatureCollection } from "geojson";
import type { GroupPayload } from "@/arches_search/AdvancedSearch/types.ts";

// Every area an advanced query compares locations against, at any depth and
// on related records too, as one collection; null when it has none. Simple
// Search draws them so a spatial condition brought over from Advanced Search
// shows on its maps.
export function collectAdvancedQueryAreas(
    query: GroupPayload | null,
): FeatureCollection | null {
    if (!query) {
        return null;
    }

    const features: Feature[] = [];

    function visit(group: GroupPayload): void {
        for (const clause of group.clauses) {
            for (const operand of clause.operands) {
                if (isFeatureCollection(operand.value)) {
                    features.push(...operand.value.features);
                }
            }
        }
        for (const childGroup of group.groups) {
            visit(childGroup);
        }
    }

    visit(query);

    if (features.length === 0) {
        return null;
    }
    return { type: "FeatureCollection", features };
}
