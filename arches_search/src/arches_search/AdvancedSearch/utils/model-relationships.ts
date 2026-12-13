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
const EDGE_ID_SEPARATOR = "->";

// One link field between two models, pointing the way its records point
export interface ModelLink {
    nodeId: string;
    sourceGraphId: string;
    targetGraphId: string;
    label: string;
}

// The links of every field drawn as one arrow per direction and model pair
export interface ModelLinkSummary {
    id: string;
    sourceGraphId: string;
    targetGraphId: string;
    fieldLabels: string[];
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

// The pair endpoint lists the link fields of both models: those of the chosen
// model point out of it, those of the other model point into it. A model
// linked to itself comes back twice (as "outer" and "inner"), so only the
// first copy is read.
export function collectModelLinks(
    anchorGraphId: string,
    otherGraphId: string,
    pairOptions: RelatableGraphOption[],
): ModelLink[] {
    const isSelfLink = anchorGraphId === otherGraphId;
    const graphOptions = isSelfLink ? pairOptions.slice(0, 1) : pairOptions;
    const linksByNodeId = new Map<string, ModelLink>();

    for (const graphOption of graphOptions) {
        for (const linkNode of collectLinkNodes(graphOption.children, [])) {
            const isOutgoing = linkNode.data.graph_id === anchorGraphId;
            linksByNodeId.set(linkNode.data.id, {
                nodeId: linkNode.data.id,
                sourceGraphId: isOutgoing ? anchorGraphId : otherGraphId,
                targetGraphId: isOutgoing ? otherGraphId : anchorGraphId,
                label: linkNode.label || linkNode.data.name,
            });
        }
    }
    return [...linksByNodeId.values()];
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
        const id = `${link.sourceGraphId}${EDGE_ID_SEPARATOR}${link.targetGraphId}`;
        const summary = summariesById.get(id) ?? {
            id,
            sourceGraphId: link.sourceGraphId,
            targetGraphId: link.targetGraphId,
            fieldLabels: [],
        };
        if (!summary.fieldLabels.includes(link.label)) {
            summary.fieldLabels.push(link.label);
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
    const linkCountByGraphId = new Map<string, number>();
    for (const link of links) {
        const otherGraphId =
            link.sourceGraphId === anchorGraph.graphid
                ? link.targetGraphId
                : link.sourceGraphId;
        linkCountByGraphId.set(
            otherGraphId,
            (linkCountByGraphId.get(otherGraphId) ?? 0) + 1,
        );
    }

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
            related_count: links.length,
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

    const edges: GraphEdge[] = summaries.map((summary) => ({
        id: summary.id,
        source: summary.sourceGraphId,
        target: summary.targetGraphId,
        relationship_type_id: summary.id,
        relationship_type_label: summary.fieldLabels.join(", "),
        inverse_relationship_type_id: "",
        inverse_relationship_type_label: "",
        notes: "",
        on_path: false,
    }));

    return { nodes, edges, links: summaries };
}
