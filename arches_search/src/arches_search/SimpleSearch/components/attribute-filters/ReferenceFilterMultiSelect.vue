<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import MultiSelect from "openvue/multiselect";

import { fetchControlledListReferenceValues } from "@/arches_search/SimpleSearch/api.ts";
import { recordControlledListSize } from "@/arches_search/SimpleSearch/components/attribute-filters/controlled-list-sizes.ts";
import {
    areAllShownSelected,
    toggleAllShown,
} from "@/arches_search/SimpleSearch/components/attribute-filters/select-all-toggle.ts";
import {
    isLabelList,
    referenceValueLabel,
    referenceValuesWithLabels,
} from "@/arches_search/AdvancedSearch/utils/reference-labels.ts";

import type { ReferenceSelectNodeValue } from "@/arches_controlled_lists/datatypes/reference-select/types.ts";
import type { NodeFilterConfigNode } from "@/arches_search/SimpleSearch/types.ts";
import type { ReferenceFilterValue } from "@/arches_search/SimpleSearch/components/attribute-filters/types.ts";

const UPDATE_MODEL_VALUE_EVENT = "update:modelValue" as const;

const { node, modelValue } = defineProps<{
    node: NodeFilterConfigNode;
    modelValue: ReferenceFilterValue | null;
}>();

const emit = defineEmits<{
    (
        event: typeof UPDATE_MODEL_VALUE_EVENT,
        value: ReferenceSelectNodeValue[],
    ): void;
}>();

const { $gettext } = useGettext();

const options = ref<ReferenceSelectNodeValue[]>([]);
const isLoading = ref(false);

const controlledListId = computed<string | null>(() => {
    const listId = node.config?.controlledList;
    return typeof listId === "string" ? listId : null;
});

// A search saved before the filter kept list items holds only their labels.
const selectedReferenceValues = computed<ReferenceSelectNodeValue[]>(() => {
    if (isLabelList(modelValue)) {
        return referenceValuesWithLabels(options.value, modelValue);
    }
    return modelValue ?? [];
});

watch(
    controlledListId,
    async (listId) => {
        if (!listId) {
            options.value = [];
            return;
        }
        isLoading.value = true;
        try {
            options.value = await fetchControlledListReferenceValues(listId);
            recordControlledListSize(listId, options.value.length);
        } catch (error) {
            console.error(
                "[ReferenceFilterMultiSelect] failed to load controlled list items:",
                error,
            );
            options.value = [];
        } finally {
            isLoading.value = false;
        }
    },
    { immediate: true },
);

function onSelectionChange(value: ReferenceSelectNodeValue[]): void {
    emit(UPDATE_MODEL_VALUE_EVENT, value);
}

function selectAllLabel(shownOptions: ReferenceSelectNodeValue[]): string {
    return areAllShownSelected(shownOptions, selectedReferenceValues.value)
        ? $gettext("Select none")
        : $gettext("Select all");
}

function onToggleAll(shownOptions: ReferenceSelectNodeValue[]): void {
    emit(
        UPDATE_MODEL_VALUE_EVENT,
        toggleAllShown(shownOptions, selectedReferenceValues.value),
    );
}
</script>

<template>
    <div class="reference-filter">
        <MultiSelect
            class="reference-filter-select"
            data-key="uri"
            overlay-class="reference-filter-overlay"
            :input-id="node.node_alias"
            :model-value="selectedReferenceValues"
            :options="options"
            :option-label="referenceValueLabel"
            :loading="isLoading"
            :filter="true"
            :filter-placeholder="$gettext('Filter list')"
            :auto-filter-focus="true"
            :placeholder="$gettext('Select options...')"
            :show-clear="true"
            :show-toggle-all="false"
            :highlight-on-select="true"
            :fluid="true"
            :disabled="options.length === 0 && !isLoading"
            :aria-label="node.label"
            @update:model-value="onSelectionChange"
        >
            <template #header="{ options: shownOptions }">
                <button
                    v-if="shownOptions.length > 0"
                    type="button"
                    class="select-all-toggle"
                    @click="onToggleAll(shownOptions)"
                >
                    {{ selectAllLabel(shownOptions) }}
                </button>
            </template>
        </MultiSelect>
        <span
            v-if="options.length === 0 && !isLoading"
            class="status"
        >
            {{ $gettext("No options available.") }}
        </span>
    </div>
</template>

<style scoped>
.reference-filter {
    padding: 0.4rem 0 0.8rem 0;
}

.reference-filter .reference-filter-select {
    border-radius: 0.2rem;
    padding-block: 0.4rem;
    padding-inline: 0.8rem;
}

.reference-filter :deep(.p-multiselect-label) {
    font-size: 1.3rem;
}

/* The overlay is teleported to the body, outside this component's scope */
:global(.p-multiselect-overlay.reference-filter-overlay) {
    border-radius: 0.2rem;
}

/* The select all toggle sits beside the filter box, above the list */
:global(.p-multiselect-overlay.reference-filter-overlay) {
    display: grid;
    grid-template-columns: 1fr auto;
}

:global(.reference-filter-overlay .p-multiselect-header) {
    grid-row: 1;
    grid-column: 1;
}

:global(.reference-filter-overlay .p-multiselect-list-container) {
    grid-row: 2;
    grid-column: 1 / -1;
}

:global(.reference-filter-overlay .select-all-toggle) {
    grid-row: 1;
    grid-column: 2;
    align-self: center;
    margin-inline-end: 0.8rem;
    padding: 0.2rem;
    border: 0;
    background: none;
    font-size: 1.3rem;
    color: var(--p-primary-color);
    text-decoration: underline;
    white-space: nowrap;
    cursor: pointer;
}

:global(.reference-filter-overlay .select-all-toggle:hover) {
    color: var(--p-primary-hover-color);
}

:global(.reference-filter-overlay .select-all-toggle:focus-visible) {
    outline: 0.15rem solid var(--p-focus-ring-color);
    outline-offset: 0.15rem;
    border-radius: 0.2rem;
}

/* Selected options are highlighted instead of checked */
:global(.reference-filter-overlay .p-multiselect-option .p-checkbox) {
    display: none;
}

:global(
        .reference-filter-overlay .p-multiselect-filter-container .p-inputtext
    ) {
    border-radius: 0.2rem;
    font-size: 1.3rem;
}

.reference-filter .status {
    display: block;
    font-size: var(--p-arches-search-font-size);
    color: var(--p-text-muted-color);
    padding: 0.4rem 0 0 0;
    line-height: 1.5;
}
</style>
