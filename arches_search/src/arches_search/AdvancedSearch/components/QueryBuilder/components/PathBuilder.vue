<script setup lang="ts">
import { computed, inject, ref, useId, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Message from "openvue/message";
import TreeSelect from "openvue/treeselect";

import NodeTypeFilter from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/NodeTypeFilter.vue";

import { datatypeIcon } from "@/arches_modular_reports/ResourceReport/utils/datatype-icon.ts";
import {
    DATATYPE_SEMANTIC,
    NODE_TYPE_BOOLEAN,
    NODE_TYPE_DATE,
    NODE_TYPE_FILE,
    NODE_TYPE_GEOMETRY,
    NODE_TYPE_NUMBER,
    NODE_TYPE_ORDER,
    NODE_TYPE_OTHER,
    NODE_TYPE_REFERENCE,
    NODE_TYPE_RESOURCE,
    NODE_TYPE_TEXT,
    NODE_TYPE_URL,
    buildTree,
    collectKeys,
    countNodeTypes,
    filterTreeByNodeTypes,
    findNode,
    getNodeType,
    hasSelectableNode,
} from "@/arches_search/AdvancedSearch/utils/path-node-tree.ts";

import type { NodeTypeFilterOption } from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/NodeTypeFilter.vue";
import type {
    GraphModel,
    PathSelection,
    RelatableGraphOption,
    RelatableNodeOption,
} from "@/arches_search/AdvancedSearch/types.ts";
import type {
    NodeSummary,
    NodeType,
    PathNode,
} from "@/arches_search/AdvancedSearch/utils/path-node-tree.ts";

const UPDATE_SELECTED_NODE_EVENT = "update:selectedNode" as const;

// The type filter only helps when there is more than one type to choose.
const MIN_NODE_TYPES_FOR_FILTER = 2;

// Searched in addition to the label, so e.g. "date" finds every date node.
const TREE_FILTER_FIELDS = "label,searchText";

const TREE_FILTER_INPUT_SELECTOR = ".p-tree-filter-input";

const {
    graphSlugs,
    selectedNode = null,
    shouldPrependGraphName,
    graphOptionsTree,
} = defineProps<{
    // No default: absence means "use graphOptionsTree instead" (see
    // graphSelectionKey and the watcher below) — the two are mutually exclusive
    // alternate data sources, so neither can be expressed as a static default.
    graphSlugs?: string[];
    selectedNode?: PathSelection | null;
    shouldPrependGraphName?: boolean;
    graphOptionsTree?: RelatableGraphOption[];
}>();

const emit = defineEmits<{
    (
        event: typeof UPDATE_SELECTED_NODE_EVENT,
        selectedNode: PathSelection | null,
    ): void;
}>();

const getNodesForGraphId =
    inject<(graphId: string) => Promise<NodeSummary[]>>("getNodesForGraphId")!;
const graphs = inject<Readonly<{ value: GraphModel[] }>>("graphs")!;

const { $gettext } = useGettext();

// Identifies this picker's panel, so focus never lands in another picker's
// panel that is still closing.
const panelId = `path-builder-panel-${useId()}`;

const treeSelectPassThrough = {
    panel: { id: panelId },
    pcTree: {
        // The tree's expand/collapse buttons are mouse-only (tabindex -1) and
        // have no name; each tree item already exposes aria-expanded and
        // expands with the arrow keys, so hide the duplicate control from
        // assistive technology.
        nodeToggleButton: { "aria-hidden": "true" },
    },
};

let currentLoad = 0;

const isLoading = ref(false);
const configurationError = ref<Error | null>(null);
const nodeOptions = ref<PathNode[]>([]);
const selectedNodeTypes = ref<NodeType[]>([]);

const nodeTypeFilterOptions = computed((): NodeTypeFilterOption[] => {
    const counts = countNodeTypes(nodeOptions.value);
    return NODE_TYPE_ORDER.flatMap((nodeType) => {
        const count = counts[nodeType] ?? 0;
        if (count === 0) {
            return [];
        }
        return [
            {
                nodeType,
                label: getNodeTypeLabel(nodeType),
                icon: getNodeTypeIcon(nodeType),
                count,
            },
        ];
    });
});

const isNodeTypeFilterVisible = computed(() => {
    return nodeTypeFilterOptions.value.length >= MIN_NODE_TYPES_FOR_FILTER;
});

// Ignores selected types that the current tree no longer contains.
const activeNodeTypes = computed((): Set<NodeType> => {
    if (!isNodeTypeFilterVisible.value) {
        return new Set();
    }
    const presentTypes = new Set(
        nodeTypeFilterOptions.value.map((option) => option.nodeType),
    );
    return new Set(
        selectedNodeTypes.value.filter((nodeType) => {
            return presentTypes.has(nodeType);
        }),
    );
});

const displayedNodeOptions = computed((): PathNode[] => {
    const filteredNodes = filterTreeByNodeTypes(
        nodeOptions.value,
        activeNodeTypes.value,
        new Set(Object.keys(selectedKeys.value)),
    );
    return addSearchText(filteredNodes);
});

const graphSelectionKey = computed(() => {
    if (graphOptionsTree) {
        return `options::${graphOptionsTree.map((graphOption) => graphOption.key).join("|")}`;
    }
    return (graphSlugs ?? []).join("|");
});

const hasSelectableNodes = computed(() => {
    return hasSelectableNode(nodeOptions.value);
});

const expandedKeys = computed(() => {
    return collectKeys(displayedNodeOptions.value);
});

const selectedKeys = computed({
    get(): Record<string, boolean> {
        if (!selectedNode?.graph_slug || !selectedNode.node_alias) {
            return {};
        }

        const matchingNode = findNode(nodeOptions.value, (node) => {
            return (
                node.data.graph_slug === selectedNode.graph_slug &&
                node.data.alias === selectedNode.node_alias &&
                (selectedNode.is_inverse === undefined ||
                    node.data.is_inverse === selectedNode.is_inverse) &&
                node.selectable !== false
            );
        });

        if (!matchingNode) {
            return {};
        }

        return { [matchingNode.key]: true };
    },
    set(newSelectionKeys: unknown) {
        const selectionMap = Object(newSelectionKeys) as Record<
            string,
            unknown
        >;
        const selectedKey =
            Object.keys(selectionMap).find((key) => {
                return selectionMap[key] === true;
            }) ?? null;

        let matchingNode: PathNode | null = null;
        if (selectedKey) {
            matchingNode = findNode(nodeOptions.value, (node) => {
                return node.key === selectedKey;
            });
        }
        if (!matchingNode || matchingNode.selectable === false) {
            emit(UPDATE_SELECTED_NODE_EVENT, null);

            return;
        }

        emit(UPDATE_SELECTED_NODE_EVENT, {
            graph_slug: matchingNode.data.graph_slug!,
            node_alias: matchingNode.data.alias,
            is_inverse: matchingNode.data.is_inverse,
        });
    },
});

watch(
    graphSelectionKey,
    async () => {
        selectedNodeTypes.value = [];

        if (graphOptionsTree) {
            nodeOptions.value = buildTree(
                flattenGraphOptionsTree(graphOptionsTree),
            );
            return;
        }

        const activeGraphSlugs = graphSlugs ?? [];
        if (activeGraphSlugs.length === 0) {
            clearState();
            return;
        }

        await loadNodes(activeGraphSlugs);
    },
    { immediate: true },
);

function clearState(): void {
    nodeOptions.value = [];
}

// TreeSelect focuses its own field when the panel opens; move focus to the
// search box so the user can type straight away. Closing the panel returns
// focus to the field.
function focusFilterInput(): void {
    document
        .getElementById(panelId)
        ?.querySelector<HTMLInputElement>(TREE_FILTER_INPUT_SELECTOR)
        ?.focus();
}

function getNodeTypeLabel(nodeType: NodeType): string {
    switch (nodeType) {
        case NODE_TYPE_TEXT:
            return $gettext("Text");
        case NODE_TYPE_REFERENCE:
            return $gettext("Reference");
        case NODE_TYPE_RESOURCE:
            return $gettext("Resource");
        case NODE_TYPE_DATE:
            return $gettext("Date");
        case NODE_TYPE_NUMBER:
            return $gettext("Number");
        case NODE_TYPE_BOOLEAN:
            return $gettext("Boolean");
        case NODE_TYPE_GEOMETRY:
            return $gettext("Geometry");
        case NODE_TYPE_FILE:
            return $gettext("File");
        case NODE_TYPE_URL:
            return $gettext("URL");
        case NODE_TYPE_OTHER:
        default:
            return $gettext("Other");
    }
}

// The icon of the first node of that type, so it matches the row icons.
function getNodeTypeIcon(nodeType: NodeType): string {
    const firstNodeOfType = findNode(nodeOptions.value, (node) => {
        return (
            node.selectable !== false &&
            getNodeType(node.data.datatype) === nodeType
        );
    });
    return datatypeIcon(firstNodeOfType?.data.datatype ?? "");
}

function getNodeLabelForDatatype(datatype: string): string {
    return getNodeTypeLabel(getNodeType(datatype));
}

function addSearchText(nodes: PathNode[]): PathNode[] {
    return nodes.map((node) => {
        const searchText =
            node.selectable === false
                ? ""
                : `${getNodeLabelForDatatype(node.data.datatype)} ${node.data.datatype}`;
        return {
            ...node,
            searchText,
            children: addSearchText(node.children),
        };
    });
}

function getSelectedNodeDatatype(treeSelectValue: unknown): string | null {
    const firstSelectedNode = (
        treeSelectValue as Array<{ data?: NodeSummary }>
    )?.[0]?.data;
    return firstSelectedNode?.datatype ?? null;
}

function flattenGraphOptionsTree(
    graphOptions: RelatableGraphOption[],
): NodeSummary[] {
    const flatNodeSummaries: NodeSummary[] = [];

    function visit(
        relatableNode: RelatableNodeOption,
        graphSlug: string,
        graphLabel: string,
        parentKey: string,
    ): void {
        flatNodeSummaries.push({
            id: relatableNode.key,
            alias: relatableNode.data.alias,
            name: relatableNode.data.name,
            datatype: relatableNode.data.datatype,
            sortorder: flatNodeSummaries.length,
            card_x_node_x_widget_label: relatableNode.label,
            semantic_parent_id: parentKey,
            graph_slug: graphSlug,
            graph_label: graphLabel,
            is_inverse: relatableNode.data.is_inverse,
        });

        for (const childNode of relatableNode.children) {
            visit(childNode, graphSlug, graphLabel, relatableNode.key);
        }
    }

    for (const graphOption of graphOptions) {
        // Kept visible so a self-relationship's two identically-named branches stay distinguishable.
        flatNodeSummaries.push({
            id: graphOption.key,
            alias: "",
            name: graphOption.label,
            datatype: DATATYPE_SEMANTIC,
            sortorder: flatNodeSummaries.length,
            card_x_node_x_widget_label: graphOption.label,
            semantic_parent_id: null,
            graph_slug: graphOption.data.slug,
        });

        for (const rootNode of graphOption.children) {
            visit(
                rootNode,
                graphOption.data.slug,
                graphOption.label,
                graphOption.key,
            );
        }
    }

    return flatNodeSummaries;
}

async function loadNodes(activeGraphSlugs: string[]): Promise<void> {
    currentLoad++;
    const thisLoad = currentLoad;
    isLoading.value = true;
    configurationError.value = null;
    clearState();

    try {
        const perGraphTrees = await Promise.all(
            activeGraphSlugs.map(async (slug) => {
                const matchingGraph = graphs.value.find((graph) => {
                    return graph.slug === slug;
                });
                if (!matchingGraph) {
                    return [];
                }

                const flatNodes = await getNodesForGraphId(
                    matchingGraph.graphid,
                );
                const nodesWithSlug = flatNodes.map((node) => {
                    return {
                        ...node,
                        graph_slug: node.graph_slug || matchingGraph.slug,
                    };
                });

                return buildTree(nodesWithSlug);
            }),
        );

        if (thisLoad !== currentLoad) {
            return;
        }

        nodeOptions.value = perGraphTrees.flat();
    } catch (error) {
        if (thisLoad !== currentLoad) {
            return;
        }
        configurationError.value = error as Error;
        clearState();
    } finally {
        if (thisLoad === currentLoad) {
            isLoading.value = false;
        }
    }
}

function getGraphLabelPrefix(treeSelectValue: unknown): string {
    const firstSelectedNode = (
        treeSelectValue as Array<{ data?: NodeSummary }>
    )?.[0]?.data;

    const graphLabel =
        firstSelectedNode?.graph_label ??
        graphs.value.find((graph) => {
            return graph.slug === firstSelectedNode?.graph_slug;
        })?.name;

    if (!graphLabel) {
        return "";
    }

    return `${graphLabel}: `;
}
</script>

<template>
    <Message
        v-if="configurationError"
        severity="error"
    >
        {{ configurationError.message }}
    </Message>

    <div
        v-else
        class="path-builder"
    >
        <TreeSelect
            :key="graphSelectionKey"
            v-model="selectedKeys"
            selection-mode="single"
            style="font-size: 1.2rem"
            panel-class="path-builder-panel"
            :disabled="!hasSelectableNodes"
            :filter="true"
            :filter-by="TREE_FILTER_FIELDS"
            :filter-placeholder="$gettext('Search by name or type...')"
            :loading="isLoading"
            :placeholder="$gettext('Select node...')"
            :expanded-keys="expandedKeys"
            :options="displayedNodeOptions"
            :pt="treeSelectPassThrough"
            @show="focusFilterInput"
        >
            <template #header>
                <NodeTypeFilter
                    v-if="isNodeTypeFilterVisible"
                    v-model="selectedNodeTypes"
                    :options="nodeTypeFilterOptions"
                />
            </template>
            <template #option="{ node }">
                <span
                    class="path-builder-node"
                    :class="{
                        'path-builder-node-group': node.selectable === false,
                        'path-builder-node-dimmed': node.dimmed === true,
                    }"
                >
                    <i
                        v-if="node.selectable !== false"
                        class="path-builder-node-icon"
                        aria-hidden="true"
                        :class="datatypeIcon(node.data.datatype)"
                    />
                    <span class="path-builder-node-label">{{
                        node.label
                    }}</span>
                    <span
                        v-if="node.selectable !== false"
                        class="path-builder-node-type"
                    >
                        {{ getNodeLabelForDatatype(node.data.datatype) }}
                    </span>
                </span>
            </template>
            <template #value="valueSlotProps">
                <span
                    v-if="
                        valueSlotProps.value && valueSlotProps.value.length > 0
                    "
                    class="path-builder-value"
                >
                    <i
                        v-if="getSelectedNodeDatatype(valueSlotProps.value)"
                        class="path-builder-node-icon"
                        aria-hidden="true"
                        :class="
                            datatypeIcon(
                                getSelectedNodeDatatype(valueSlotProps.value)!,
                            )
                        "
                    />
                    <span>
                        <template v-if="shouldPrependGraphName">
                            {{ getGraphLabelPrefix(valueSlotProps.value) }}
                        </template>

                        {{ valueSlotProps.value[0].label }}
                    </span>
                </span>
                <span v-else>{{ valueSlotProps.placeholder }}</span>
            </template>
        </TreeSelect>
    </div>
</template>

<style scoped>
.path-builder {
    display: flex;
    gap: 0.5rem;
}

.path-builder .path-builder-value {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
}

.path-builder .path-builder-node-icon {
    flex-shrink: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}
</style>

<style>
/* The dropdown panel is teleported to <body>, outside the scoped root, so
   its rows are styled through the panel class set on the TreeSelect. */
.path-builder-panel {
    --path-builder-panel-filter-padding-block: 0.8rem;
    --path-builder-panel-filter-padding-inline: 0.9rem;
    max-inline-size: 70rem;
}

/* Keep the search box in view while the tree scrolls. The padding sits on
   the sticky row itself so rows scrolling underneath stay hidden. */
.path-builder-panel .p-tree-filter {
    position: sticky;
    inset-block-start: 0;
    z-index: 1;
    margin: 0;
    padding-block: var(--path-builder-panel-filter-padding-block);
    padding-inline: var(--path-builder-panel-filter-padding-inline);
    background: var(--p-treeselect-overlay-background);
}

/* The search icon is placed from the row's edge, so move it in by the
   row's padding to keep it inside the box. */
.path-builder-panel .p-tree-filter .p-inputicon:last-child {
    inset-inline-end: calc(
        var(--path-builder-panel-filter-padding-inline) +
            var(--p-form-field-padding-x)
    );
}

.path-builder-panel .p-tree-node-content:has(.path-builder-node-group) {
    border-radius: 0.2rem;
    background: var(--arches-search-node-group-bg);
}

.path-builder-panel .p-tree-node-content:has(.path-builder-node-group):hover {
    background: var(--arches-search-node-group-hover-bg);
}

.path-builder-panel .p-tree-node-label {
    display: flex;
    flex: 1;
    min-inline-size: 0;
}

.path-builder-panel .path-builder-node {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 0.6rem;
    min-inline-size: 0;
}

.path-builder-panel .path-builder-node-icon {
    flex-shrink: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.path-builder-panel .path-builder-node-label {
    flex: 1;
    min-inline-size: 0;
}

.path-builder-panel .path-builder-node-group .path-builder-node-label {
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
    font-weight: 600;
    letter-spacing: 0.04rem;
    text-transform: uppercase;
}

.path-builder-panel .path-builder-node-dimmed .path-builder-node-label {
    color: var(--p-text-muted-color);
}

.path-builder-panel .path-builder-node-type {
    flex-shrink: 0;
    padding-block: 0.1rem;
    padding-inline: 0.6rem;
    border: 0.1rem solid var(--arches-search-chip-search-border);
    border-radius: 0.2rem;
    background: var(--arches-search-chip-search-bg);
    color: var(--arches-search-chip-search-text);
    font-size: 1rem;
}
</style>
