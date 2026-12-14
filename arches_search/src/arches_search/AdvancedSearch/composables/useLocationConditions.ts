import { computed, inject, ref, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import { useQueryBuilder } from "@/arches_search/AdvancedSearch/composables/useQueryBuilder.ts";
import {
    collectLocationConditions,
    locationConditionAreas,
} from "@/arches_search/AdvancedSearch/utils/location-conditions.ts";

import type { ComputedRef, Ref } from "vue";
import type { FeatureCollection } from "geojson";
import type { GraphModel, Node } from "@/arches_search/AdvancedSearch/types.ts";
import type { LocationCondition } from "@/arches_search/AdvancedSearch/utils/location-conditions.ts";

export interface LabeledLocationCondition extends LocationCondition {
    label: string;
}

// The location conditions of the query being built, each named by its model
// and field, and their areas, for the results map to show and link back to.
export function useLocationConditions(): {
    conditions: ComputedRef<LabeledLocationCondition[]>;
    areas: ComputedRef<FeatureCollection>;
} {
    const { root, lookups } = useQueryBuilder();
    const graphs = inject<Ref<GraphModel[]>>("graphs")!;
    const getNodesForGraphId =
        inject<(graphId: string) => Promise<Node[]>>("getNodesForGraphId")!;
    const { $gettext } = useGettext();

    // Field names by "graph slug:alias", filled in as nodes load
    const fieldLabels = ref<Map<string, string>>(new Map());

    const rawConditions = computed<LocationCondition[]>(() =>
        root.value ? collectLocationConditions(root.value, lookups) : [],
    );

    watchEffect(() => {
        for (const condition of rawConditions.value) {
            if (condition.nodeAlias) {
                void loadFieldLabel(condition.graphSlug, condition.nodeAlias);
            }
        }
    });

    const conditions = computed<LabeledLocationCondition[]>(() =>
        rawConditions.value.map((condition) => ({
            ...condition,
            label: conditionLabel(condition),
        })),
    );

    const areas = computed<FeatureCollection>(() =>
        locationConditionAreas(rawConditions.value),
    );

    function conditionLabel(condition: LocationCondition): string {
        const modelName =
            graphs.value
                .find((graph) => graph.slug === condition.graphSlug)
                ?.name.trim() ?? condition.graphSlug;
        const fieldName = condition.nodeAlias
            ? fieldLabels.value.get(
                  `${condition.graphSlug}:${condition.nodeAlias}`,
              ) ?? condition.nodeAlias
            : $gettext("any location");
        return $gettext(
            "%{model}: %{field}",
            { model: modelName, field: fieldName },
            true,
        );
    }

    async function loadFieldLabel(
        graphSlug: string,
        nodeAlias: string,
    ): Promise<void> {
        const key = `${graphSlug}:${nodeAlias}`;
        if (fieldLabels.value.has(key)) {
            return;
        }
        const graph = graphs.value.find(
            (candidate) => candidate.slug === graphSlug,
        );
        if (!graph) {
            return;
        }
        try {
            const nodes = await getNodesForGraphId(graph.graphid);
            // A card heading can share its top node's alias; the field
            // itself is the one that can be picked
            const node = nodes.find(
                (candidate) =>
                    candidate.alias === nodeAlias &&
                    candidate.selectable !== false,
            );
            const label = node?.card_x_node_x_widget_label || node?.name;
            if (label) {
                fieldLabels.value = new Map(fieldLabels.value).set(key, label);
            }
        } catch {
            // The alias stands in for the name, which is still recognizable
        }
    }

    return { conditions, areas };
}
