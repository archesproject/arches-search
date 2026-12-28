import type { GraphEdge } from "@/arches_search/RelationshipGraph/types.ts";

// The path edges recorded against the way the path runs, from the resource it
// starts at to the one it ends at. Every edge of a shortest path joins two
// resources one step apart, so counting steps out from the start along the
// path edges tells which end of each edge comes first. Edges whose ends cannot
// be told apart that way are left as recorded.
export function findReversedPathEdgeIds(
    edges: GraphEdge[],
    fromResourceId: string,
): Set<string> {
    const pathEdges = edges.filter((edge) => edge.on_path);

    const neighbors = new Map<string, string[]>();
    for (const edge of pathEdges) {
        addNeighbor(neighbors, edge.source, edge.target);
        addNeighbor(neighbors, edge.target, edge.source);
    }

    const stepsFromStart = new Map<string, number>([[fromResourceId, 0]]);
    const queue = [fromResourceId];
    for (let index = 0; index < queue.length; index++) {
        const resourceId = queue[index];
        const steps = stepsFromStart.get(resourceId) as number;
        for (const neighborId of neighbors.get(resourceId) ?? []) {
            if (!stepsFromStart.has(neighborId)) {
                stepsFromStart.set(neighborId, steps + 1);
                queue.push(neighborId);
            }
        }
    }

    const reversedIds = new Set<string>();
    for (const edge of pathEdges) {
        const sourceSteps = stepsFromStart.get(edge.source);
        const targetSteps = stepsFromStart.get(edge.target);
        if (
            sourceSteps !== undefined &&
            targetSteps !== undefined &&
            targetSteps < sourceSteps
        ) {
            reversedIds.add(edge.id);
        }
    }
    return reversedIds;
}

function addNeighbor(
    neighbors: Map<string, string[]>,
    resourceId: string,
    neighborId: string,
): void {
    const known = neighbors.get(resourceId);
    if (known) {
        known.push(neighborId);
    } else {
        neighbors.set(resourceId, [neighborId]);
    }
}
