import type {
    GraphModel,
    RelatableGraphOption,
    RelatableNodeOption,
} from "@/arches_search/AdvancedSearch/types.ts";
import type {
    GraphEdge,
    GraphNode,
    ResourceModel,
} from "@/arches_search/RelationshipGraph/types.ts";

const LINK_DATATYPES = new Set(["resource-instance", "resource-instance-list"]);
const OUTGOING_ID_PREFIX = "out:";
const INCOMING_ID_PREFIX = "in:";

// One link field, followed one way: what a Relationship filter needs to name
// it (the field's model, its alias and the direction) and how to draw it.
export interface ModelLinkField {
    nodeId: string;
    label: string;
    nodeGraphSlug: string;
    nodeAlias: string;
    // True when the field belongs to the other model and points at the
    // chosen one, so it is followed backwards
    isInverse: boolean;
}

export interface ModelLink extends ModelLinkField {
    sourceGraphId: string;
    targetGraphId: string;
    relatedGraphId: string;
    relatedGraphSlug: string;
}

// The fields that link the chosen model to one other model in one direction
export interface ModelLinkSummary {
    id: string;
    sourceGraphId: string;
    targetGraphId: string;
    isOutgoing: boolean;
    relatedGraphId: string;
    relatedGraphSlug: string;
    fields: ModelLinkField[];
}

export interface RelatedGraph {
    graph_id: string;
    slug: string;
}

export interface ModelRelationshipDiagram {
    nodes: GraphNode[];
    edges: GraphEdge[];
    links: ModelLinkSummary[];
}

function collectLinkNodes(
    options: RelatableNodeOption[],
    found: RelatableNodeOption[],
): RelatableNodeOption[] {
    for (const option of options) {
        if (LINK_DATATYPES.has(option.data.datatype)) {
            found.push(option);
        }
        collectLinkNodes(option.children, found);
    }
    return found;
}

// The pair endpoint lists the link fields of both models, each with the
// direction a Relationship filter follows it: those of the chosen model point
// out of it, those of the other model point into it. A model linked to itself
// comes back twice, as "outer" (records it links to) and "inner" (records
// that link to it), so each self link is read in both directions.
export function collectModelLinks(
    anchorGraphId: string,
    relatedGraph: RelatedGraph,
    pairOptions: RelatableGraphOption[],
): ModelLink[] {
    const linksByKey = new Map<string, ModelLink>();

    for (const graphOption of pairOptions) {
        for (const linkNode of collectLinkNodes(graphOption.children, [])) {
            const isInverse = linkNode.data.is_inverse;
            linksByKey.set(`${linkNode.data.id}:${isInverse}`, {
                nodeId: linkNode.data.id,
                label: linkNode.label || linkNode.data.name,
                nodeGraphSlug: graphOption.data.slug,
                nodeAlias: linkNode.data.alias,
                isInverse,
                sourceGraphId: isInverse
                    ? relatedGraph.graph_id
                    : anchorGraphId,
                targetGraphId: isInverse
                    ? anchorGraphId
                    : relatedGraph.graph_id,
                relatedGraphId: relatedGraph.graph_id,
                relatedGraphSlug: relatedGraph.slug,
            });
        }
    }
    return [...linksByKey.values()];
}

export function toResourceModel(graph: GraphModel): ResourceModel {
    return {
        id: graph.graphid,
        name: graph.name,
        color: graph.color,
        icon: graph.iconclass || null,
    };
}

export function summarizeModelLinks(links: ModelLink[]): ModelLinkSummary[] {
    const summariesById = new Map<string, ModelLinkSummary>();

    for (const link of links) {
        const isOutgoing = !link.isInverse;
        const id = `${isOutgoing ? OUTGOING_ID_PREFIX : INCOMING_ID_PREFIX}${link.relatedGraphId}`;
        const summary = summariesById.get(id) ?? {
            id,
            sourceGraphId: link.sourceGraphId,
            targetGraphId: link.targetGraphId,
            isOutgoing,
            relatedGraphId: link.relatedGraphId,
            relatedGraphSlug: link.relatedGraphSlug,
            fields: [],
        };
        if (!summary.fields.some((field) => field.nodeId === link.nodeId)) {
            summary.fields.push({
                nodeId: link.nodeId,
                label: link.label,
                nodeGraphSlug: link.nodeGraphSlug,
                nodeAlias: link.nodeAlias,
                isInverse: link.isInverse,
            });
        }
        summariesById.set(id, summary);
    }
    return [...summariesById.values()];
}

// The chosen model in the middle, every model one link away around it. Node
// size follows the number of link fields, so a closely tied model stands out.
export function buildModelRelationshipDiagram(
    anchorGraph: GraphModel,
    relatedGraphs: GraphModel[],
    links: ModelLink[],
): ModelRelationshipDiagram {
    const summaries = summarizeModelLinks(links);
    // A self link is listed both ways but is still one field
    const nodeIdsByGraphId = new Map<string, Set<string>>();
    for (const link of links) {
        const nodeIds = nodeIdsByGraphId.get(link.relatedGraphId) ?? new Set();
        nodeIds.add(link.nodeId);
        nodeIdsByGraphId.set(link.relatedGraphId, nodeIds);
    }
    const linkCountByGraphId = new Map(
        [...nodeIdsByGraphId].map(([graphId, nodeIds]) => [
            graphId,
            nodeIds.size,
        ]),
    );
    const fieldCount = new Set(links.map((link) => link.nodeId)).size;

    const linkedGraphs = relatedGraphs.filter(
        (graph) =>
            graph.graphid !== anchorGraph.graphid &&
            linkCountByGraphId.has(graph.graphid),
    );

    const nodes: GraphNode[] = [
        {
            id: anchorGraph.graphid,
            name: anchorGraph.name,
            model: toResourceModel(anchorGraph),
            is_seed: true,
            related_count: fieldCount,
            on_path: false,
        },
        ...linkedGraphs.map((graph) => ({
            id: graph.graphid,
            name: graph.name,
            model: toResourceModel(graph),
            is_seed: false,
            related_count: linkCountByGraphId.get(graph.graphid) ?? 0,
            on_path: false,
        })),
    ];

    // A self link read backwards is the same loop, so it is drawn once
    const drawnSummaries = summaries.filter(
        (summary) =>
            summary.isOutgoing ||
            summary.relatedGraphId !== anchorGraph.graphid,
    );
    const edges: GraphEdge[] = drawnSummaries.map((summary) => ({
        id: summary.id,
        source: summary.sourceGraphId,
        target: summary.targetGraphId,
        relationship_type_id: summary.id,
        relationship_type_label: summary.fields
            .map((field) => field.label)
            .join(", "),
        inverse_relationship_type_id: "",
        inverse_relationship_type_label: "",
        notes: "",
        on_path: false,
    }));

    return { nodes, edges, links: summaries };
}
