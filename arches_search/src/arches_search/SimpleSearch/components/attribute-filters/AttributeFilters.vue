<script setup lang="ts">
import { ref } from "vue";
import { useGettext } from "vue3-gettext";

import Accordion from "openvue/accordion";
import AccordionPanel from "openvue/accordionpanel";
import AccordionHeader from "openvue/accordionheader";
import AccordionContent from "openvue/accordioncontent";

import SidePanelHeader from "@/arches_search/SimpleSearch/components/SidePanelHeader.vue";

import { getAttributeFilterEntry } from "@/arches_search/SimpleSearch/components/attribute-filters/registry.ts";

import type { Component } from "vue";
import type { NodeFilterConfigNode } from "@/arches_search/SimpleSearch/types.ts";

const { $gettext } = useGettext();

defineProps<{
    nodes: NodeFilterConfigNode[];
    values: Record<string, unknown>;
}>();

const emit = defineEmits<{
    (event: "update:value", nodeAlias: string, value: unknown): void;
    (event: "close"): void;
}>();

const expandedPanels = ref<string[]>([]);

function componentFor(node: NodeFilterConfigNode): Component | null {
    return getAttributeFilterEntry(node.datatype)?.component ?? null;
}
</script>

<template>
    <div class="attribute-filters">
        <SidePanelHeader
            icon="pi pi-filter"
            :title="$gettext('Attribute Filters')"
            @close="emit('close')"
        />

        <div class="attribute-filters-body">
            <span
                v-if="nodes.length === 0"
                class="attribute-filters-empty-state"
            >
                {{
                    $gettext(
                        "No filters have been configured for this resource type.",
                    )
                }}
            </span>

            <Accordion
                v-else
                v-model:value="expandedPanels"
                :multiple="true"
                :lazy="true"
            >
                <AccordionPanel
                    v-for="node in nodes"
                    :key="node.node_alias"
                    :value="node.node_alias"
                >
                    <AccordionHeader>{{ node.label }}</AccordionHeader>
                    <AccordionContent>
                        <component
                            :is="componentFor(node)"
                            v-if="componentFor(node)"
                            :node="node"
                            :model-value="values[node.node_alias] ?? null"
                            @update:model-value="
                                emit('update:value', node.node_alias, $event)
                            "
                        />
                        <div
                            v-else
                            class="unsupported"
                        >
                            {{
                                $gettext(
                                    "Filtering is not supported for this field yet.",
                                )
                            }}
                        </div>
                    </AccordionContent>
                </AccordionPanel>
            </Accordion>
        </div>
    </div>
</template>

<style scoped>
.attribute-filters {
    display: flex;
    flex-direction: column;
    background-color: var(--arches-search-card-bg);
    height: 100%;
}

.attribute-filters .attribute-filters-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1.6rem;
    min-block-size: 0;
    padding: 2rem;
    overflow-y: auto;
}

.attribute-filters :deep(.p-accordioncontent-wrapper) {
    min-inline-size: 0;
}

.attribute-filters :deep(.p-accordionheader) {
    font-size: 1.4rem;
}

.attribute-filters-empty-state {
    display: block;
    padding: 1rem;
    border-radius: 0.5rem;
    font-size: 1.2rem;
    color: var(--p-text-muted-color);
    line-height: 1.5;
}

.unsupported {
    font-size: 1.3rem;
    color: var(--p-text-muted-color);
    padding: 0.4rem 0 0.8rem 0;
    line-height: 1.5;
}
</style>
