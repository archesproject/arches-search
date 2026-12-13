import { inject, ref, toValue, watchEffect } from "vue";

import {
    buildModelRelationshipDiagram,
    collectModelLinks,
} from "@/arches_search/AdvancedSearch/utils/model-relationships.ts";

import type { MaybeRefOrGetter, Ref } from "vue";
import type {
    GraphModel,
    RelatableNodesTreeForGraphPairResponse,
    RelatableNodesTreeResponse,
} from "@/arches_search/AdvancedSearch/types.ts";
import type { ModelRelationshipDiagram } from "@/arches_search/AdvancedSearch/utils/model-relationships.ts";

// The models one link away from the chosen model, and the fields that link
// them. Uses the cached lookups Advanced Search provides, so the Relationship
// editor in the query builder reuses what this fetched.
export function useModelRelationships(
    graphSlug: MaybeRefOrGetter<string | null>,
) {
    const graphs = inject<Ref<GraphModel[]>>("graphs")!;
    const getRelatableNodesTreeForGraphId = inject<
        (graphId: string) => Promise<RelatableNodesTreeResponse>
    >("getRelatableNodesTreeForGraphId")!;
    const getRelatableNodesTreeForGraphPair = inject<
        (
            graphId: string,
            otherGraphId: string,
        ) => Promise<RelatableNodesTreeForGraphPairResponse>
    >("getRelatableNodesTreeForGraphPair")!;

    const diagram = ref<ModelRelationshipDiagram | null>(null);
    const isLoading = ref(false);
    const hasFailed = ref(false);
    // Bumped on every load, so a slow answer for a model the user has since
    // left is not drawn
    let loadCount = 0;

    watchEffect(() => {
        void loadDiagram(toValue(graphSlug));
    });

    async function loadDiagram(slug: string | null): Promise<void> {
        const loadId = ++loadCount;
        const anchorGraph = graphs.value.find((graph) => graph.slug === slug);
        if (!anchorGraph) {
            diagram.value = null;
            return;
        }

        isLoading.value = true;
        hasFailed.value = false;
        try {
            const tree = await getRelatableNodesTreeForGraphId(
                anchorGraph.graphid,
            );
            const pairResponses = await Promise.all(
                tree.relatable_graphs.map((relatableGraph) =>
                    getRelatableNodesTreeForGraphPair(
                        anchorGraph.graphid,
                        relatableGraph.graph_id,
                    ).then((response) =>
                        collectModelLinks(
                            anchorGraph.graphid,
                            relatableGraph.graph_id,
                            response.options,
                        ),
                    ),
                ),
            );
            if (loadId !== loadCount) return;

            const relatedGraphIds = new Set(
                tree.relatable_graphs.map((graph) => graph.graph_id),
            );
            diagram.value = buildModelRelationshipDiagram(
                anchorGraph,
                graphs.value.filter((graph) =>
                    relatedGraphIds.has(graph.graphid),
                ),
                pairResponses.flat(),
            );
        } catch (error) {
            if (loadId !== loadCount) return;
            console.error(error);
            diagram.value = null;
            hasFailed.value = true;
        } finally {
            if (loadId === loadCount) {
                isLoading.value = false;
            }
        }
    }

    function reload(): void {
        void loadDiagram(toValue(graphSlug));
    }

    return { diagram, isLoading, hasFailed, reload };
}
