<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import type { NodeType } from "@/arches_search/AdvancedSearch/utils/path-node-tree.ts";

export type NodeTypeFilterOption = {
    nodeType: NodeType;
    label: string;
    icon: string;
    count: number;
};

const UPDATE_MODEL_VALUE_EVENT = "update:modelValue" as const;

const { options, modelValue } = defineProps<{
    options: NodeTypeFilterOption[];
    modelValue: NodeType[];
}>();

const emit = defineEmits<{
    (event: typeof UPDATE_MODEL_VALUE_EVENT, nodeTypes: NodeType[]): void;
}>();

const { $gettext } = useGettext();

function isPressed(nodeType: NodeType): boolean {
    return modelValue.includes(nodeType);
}

function toggleNodeType(nodeType: NodeType): void {
    if (isPressed(nodeType)) {
        emit(
            UPDATE_MODEL_VALUE_EVENT,
            modelValue.filter((selectedType) => {
                return selectedType !== nodeType;
            }),
        );
        return;
    }
    emit(UPDATE_MODEL_VALUE_EVENT, [...modelValue, nodeType]);
}

function clearNodeTypes(): void {
    emit(UPDATE_MODEL_VALUE_EVENT, []);
}
</script>

<template>
    <div
        class="node-type-filter"
        role="group"
        :aria-label="$gettext('Filter fields by type')"
    >
        <Button
            v-for="option in options"
            :key="option.nodeType"
            variant="outlined"
            severity="secondary"
            size="small"
            badge-severity="secondary"
            :rounded="true"
            :icon="option.icon"
            :label="option.label"
            :badge="String(option.count)"
            :aria-pressed="isPressed(option.nodeType)"
            @click="toggleNodeType(option.nodeType)"
        />
        <!-- Always rendered so the row keeps its width; hidden (and so out of
             the tab order) while no type is selected. -->
        <Button
            v-tooltip.top="$gettext('Clear type filter')"
            class="node-type-filter-clear"
            variant="outlined"
            severity="secondary"
            size="small"
            icon="pi pi-filter-slash"
            :rounded="true"
            :aria-label="$gettext('Clear type filter')"
            :style="{
                visibility: modelValue.length > 0 ? 'visible' : 'hidden',
            }"
            @click="clearNodeTypes"
        />
    </div>
</template>

<style scoped>
.node-type-filter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    padding-block: 0.8rem;
    padding-inline: 1.2rem;
    border-block-end: 0.1rem solid var(--p-content-border-color);
    background: var(--arches-search-node-type-filter-bg);
}

/* Matches the report drawer triggers in arches-modular-reports. */
.node-type-filter > .p-button {
    --p-button-label-font-weight: 600;
    gap: 0.6rem;
    block-size: 2.7rem;
    padding-block: 0;
    padding-inline: 1.2rem;
    border-color: var(--p-content-border-color);
    background: var(--p-content-background);
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    line-height: 1.2;
}

.node-type-filter > .p-button:not(:disabled):hover {
    border-color: var(--p-primary-color);
    background: var(--p-content-background);
    color: var(--p-primary-color);
}

.node-type-filter > .p-button :deep(.p-badge) {
    min-inline-size: 1.8rem;
    block-size: 1.8rem;
    font-size: 1.1rem;
    line-height: 1.8rem;
}

.node-type-filter > .p-button[aria-pressed="true"],
.node-type-filter > .p-button[aria-pressed="true"]:not(:disabled):hover {
    border-color: var(--p-primary-color);
    background: var(--p-primary-color);
    color: var(--p-primary-contrast-color);
}

.node-type-filter > .node-type-filter-clear {
    flex: none;
    inline-size: 2.7rem;
    margin-inline-start: auto;
    padding-inline: 0;
}
</style>
