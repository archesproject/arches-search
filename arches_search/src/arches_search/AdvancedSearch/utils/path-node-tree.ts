// Builds and reshapes the node tree shown in the PathBuilder node picker.

export type NodeSummary = {
    id: string;
    alias: string;
    name: string;
    datatype: string;
    sortorder: number;
    card_x_node_x_widget_label: string;
    semantic_parent_id: string | null;
    graph_slug?: string;
    graph_label?: string;
    is_inverse?: boolean;
    selectable?: boolean;
    [key: string]: unknown;
};

export type PathNode = {
    key: string;
    label: string;
    data: NodeSummary;
    children: PathNode[];
    selectable?: boolean;
    // Extra text the picker's search box matches against (e.g. type names).
    searchText?: string;
    // Kept only to hold descendants that match the type filter.
    dimmed?: boolean;
};

export const DATATYPE_SEMANTIC = "semantic";

export const NODE_TYPE_TEXT = "text";
export const NODE_TYPE_REFERENCE = "reference";
export const NODE_TYPE_RESOURCE = "resource";
export const NODE_TYPE_DATE = "date";
export const NODE_TYPE_NUMBER = "number";
export const NODE_TYPE_BOOLEAN = "boolean";
export const NODE_TYPE_GEOMETRY = "geometry";
export const NODE_TYPE_FILE = "file";
export const NODE_TYPE_URL = "url";
export const NODE_TYPE_OTHER = "other";

// Display order of the type filter buttons.
export const NODE_TYPE_ORDER = [
    NODE_TYPE_TEXT,
    NODE_TYPE_REFERENCE,
    NODE_TYPE_RESOURCE,
    NODE_TYPE_DATE,
    NODE_TYPE_NUMBER,
    NODE_TYPE_BOOLEAN,
    NODE_TYPE_GEOMETRY,
    NODE_TYPE_FILE,
    NODE_TYPE_URL,
    NODE_TYPE_OTHER,
] as const;

export type NodeType = (typeof NODE_TYPE_ORDER)[number];

// Groups datatypes the same way datatypeIcon() in arches-modular-reports
// gives them a shared icon. Datatypes not listed (e.g. from plugins) fall
// back to "other".
const NODE_TYPE_BY_DATATYPE: Record<string, NodeType> = {
    string: NODE_TYPE_TEXT,
    "non-localized-string": NODE_TYPE_TEXT,
    reference: NODE_TYPE_REFERENCE,
    concept: NODE_TYPE_REFERENCE,
    "concept-list": NODE_TYPE_REFERENCE,
    "domain-value": NODE_TYPE_REFERENCE,
    "domain-value-list": NODE_TYPE_REFERENCE,
    "resource-instance": NODE_TYPE_RESOURCE,
    "resource-instance-list": NODE_TYPE_RESOURCE,
    date: NODE_TYPE_DATE,
    edtf: NODE_TYPE_DATE,
    number: NODE_TYPE_NUMBER,
    boolean: NODE_TYPE_BOOLEAN,
    "geojson-feature-collection": NODE_TYPE_GEOMETRY,
    annotation: NODE_TYPE_GEOMETRY,
    "file-list": NODE_TYPE_FILE,
    url: NODE_TYPE_URL,
};

export function getNodeType(datatype: string): NodeType {
    return NODE_TYPE_BY_DATATYPE[datatype] ?? NODE_TYPE_OTHER;
}

export function isNodeSelectable(node: NodeSummary): boolean {
    return node.datatype !== DATATYPE_SEMANTIC && node.selectable !== false;
}

export function buildTree(nodeSummaries: NodeSummary[]): PathNode[] {
    const nodeKeyToPathNode: Record<string, PathNode> = {};
    const roots: PathNode[] = [];

    for (const nodeSummary of nodeSummaries) {
        const nodeKey = `${nodeSummary.graph_slug}:${nodeSummary.id}`;
        nodeKeyToPathNode[nodeKey] = {
            key: nodeKey,
            label:
                nodeSummary.card_x_node_x_widget_label ||
                nodeSummary.name ||
                nodeSummary.alias,
            data: nodeSummary,
            children: [],
            selectable: isNodeSelectable(nodeSummary),
        };
    }

    for (const nodeSummary of nodeSummaries) {
        const treeNode =
            nodeKeyToPathNode[`${nodeSummary.graph_slug}:${nodeSummary.id}`]!;

        if (nodeSummary.semantic_parent_id) {
            const parentNode =
                nodeKeyToPathNode[
                    `${nodeSummary.graph_slug}:${nodeSummary.semantic_parent_id}`
                ];
            (parentNode?.children ?? roots).push(treeNode);
        } else {
            roots.push(treeNode);
        }
    }

    function compareNodes(leftNode: PathNode, rightNode: PathNode): number {
        const sortOrderDifference =
            (leftNode.data.sortorder ?? 0) - (rightNode.data.sortorder ?? 0);

        if (sortOrderDifference !== 0) {
            return sortOrderDifference;
        }

        return leftNode.label.localeCompare(rightNode.label);
    }

    roots.sort(compareNodes);

    for (const node of Object.values(nodeKeyToPathNode)) {
        node.children.sort(compareNodes);
    }

    return mergeSingleNodeSubCards(pruneUnselectable(roots));
}

// Drops groups that have nothing pickable beneath them.
export function pruneUnselectable(nodes: PathNode[]): PathNode[] {
    return nodes.flatMap((node) => {
        const prunedChildren = pruneUnselectable(node.children);
        if (node.selectable !== false || prunedChildren.length > 0) {
            return [{ ...node, children: prunedChildren }];
        }
        return [];
    });
}

// A sub-card (a group below the top level) that holds one pickable node and
// nothing else adds a row without adding information, so the node takes its
// place. Top-level groups are kept so every branch still starts with a card.
export function mergeSingleNodeSubCards(
    nodes: PathNode[],
    depth = 0,
): PathNode[] {
    return nodes.map((node) => {
        const children = mergeSingleNodeSubCards(node.children, depth + 1);
        const onlyChild = children.length === 1 ? children[0] : undefined;

        if (
            depth > 0 &&
            node.selectable === false &&
            onlyChild &&
            onlyChild.selectable !== false &&
            onlyChild.children.length === 0
        ) {
            return onlyChild;
        }

        return { ...node, children };
    });
}

// Counts pickable nodes per type.
export function countNodeTypes(
    nodes: PathNode[],
): Partial<Record<NodeType, number>> {
    const counts: Partial<Record<NodeType, number>> = {};

    function visit(nodesToVisit: PathNode[]): void {
        for (const node of nodesToVisit) {
            if (node.selectable !== false) {
                const nodeType = getNodeType(node.data.datatype);
                counts[nodeType] = (counts[nodeType] ?? 0) + 1;
            }
            visit(node.children);
        }
    }

    visit(nodes);

    return counts;
}

// Keeps pickable nodes whose type is in `nodeTypes`, plus the groups above
// them. A pickable node of another type is kept (and dimmed) only when it
// has matching nodes beneath it. Nodes in `keepKeys` (the current selection)
// are always kept so the picker can still show what is selected.
export function filterTreeByNodeTypes(
    nodes: PathNode[],
    nodeTypes: ReadonlySet<NodeType>,
    keepKeys: ReadonlySet<string> = new Set(),
): PathNode[] {
    if (nodeTypes.size === 0) {
        return nodes;
    }

    return nodes.flatMap((node) => {
        const children = filterTreeByNodeTypes(
            node.children,
            nodeTypes,
            keepKeys,
        );
        const isMatch =
            node.selectable !== false &&
            nodeTypes.has(getNodeType(node.data.datatype));

        if (isMatch || keepKeys.has(node.key)) {
            return [{ ...node, children }];
        }
        if (children.length > 0) {
            return [
                {
                    ...node,
                    children,
                    dimmed: node.selectable !== false,
                },
            ];
        }
        return [];
    });
}

export function collectKeys(nodes: PathNode[]): Record<string, boolean> {
    const keys: Record<string, boolean> = {};
    const nodesToVisit = [...nodes];
    while (nodesToVisit.length > 0) {
        const currentNode = nodesToVisit.pop()!;
        keys[currentNode.key] = true;
        nodesToVisit.push(...currentNode.children);
    }
    return keys;
}

export function findNode(
    nodes: PathNode[],
    predicate: (node: PathNode) => boolean,
): PathNode | null {
    for (const node of nodes) {
        if (predicate(node)) {
            return node;
        }

        const found = findNode(node.children, predicate);
        if (found) {
            return found;
        }
    }
    return null;
}

export function hasSelectableNode(nodes: PathNode[]): boolean {
    return nodes.some((node) => {
        return node.selectable !== false || hasSelectableNode(node.children);
    });
}
