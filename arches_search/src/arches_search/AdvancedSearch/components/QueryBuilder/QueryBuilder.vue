<script setup lang="ts">
import { computed, inject, ref } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";
import Select from "openvue/select";
import Tag from "openvue/tag";

import QueryAddButtons from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/QueryAddButtons.vue";
import QueryItemList from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/QueryItemList.vue";
import QueryLogicSelect from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/QueryLogicSelect.vue";

import { useQueryDescription } from "@/arches_search/AdvancedSearch/composables/useQueryDescription.ts";
import { useQueryBuilder } from "@/arches_search/AdvancedSearch/composables/useQueryBuilder.ts";

import type { Ref } from "vue";
import type {
    AdvancedSearchFacet,
    GraphModel,
} from "@/arches_search/AdvancedSearch/types.ts";

const SEARCH_EVENT = "search" as const;
const DESCRIBE_EVENT = "describe" as const;
const CLEAR_ALL_EVENT = "clear-all" as const;
const CHANGE_MODEL_EVENT = "change-model" as const;
const EMPTY_HINT_ID = "query-builder-empty-hint";

const { isSearching } = defineProps<{
    isSearching: boolean;
}>();

const emit = defineEmits<{
    (event: typeof SEARCH_EVENT): void;
    (event: typeof DESCRIBE_EVENT): void;
    (event: typeof CLEAR_ALL_EVENT): void;
    (event: typeof CHANGE_MODEL_EVENT): void;
}>();

const graphs = inject<Ref<GraphModel[]>>("graphs")!;
const datatypesToAdvancedSearchFacets = inject<
    Ref<Record<string, AdvancedSearchFacet[]>>
>("datatypesToAdvancedSearchFacets")!;

const { $gettext, $pgettext } = useGettext();
const queryBuilder = useQueryBuilder();
const { root, prunedPayload, hasUnsearchedChanges } = queryBuilder;
const { description } = useQueryDescription({
    payload: prunedPayload,
    graphs,
    datatypesToAdvancedSearchFacets,
});

const pendingGraphSlug = ref<string | null>(null);

const hasConditions = computed<boolean>(
    () => (root.value?.items.length ?? 0) > 0,
);

const resourceModelOptions = computed<{ label: string; value: string }[]>(() =>
    graphs.value
        .filter((graph) => graph.isresource && graph.is_active)
        .map((graph) => ({ label: graph.name, value: graph.slug })),
);

// A disabled button shows no tooltip of its own in some browsers, so the
// reason sits on a wrapper around it
const describeDisabledReason = computed<string | undefined>(() => {
    if (prunedPayload.value) {
        return undefined;
    }
    return $gettext("Complete at least one condition to describe the query.");
});

const pendingGraphName = computed<string>(
    () =>
        resourceModelOptions.value.find(
            (option) => option.value === pendingGraphSlug.value,
        )?.label ?? "",
);

function onSelectGraph(graphSlug: string): void {
    if (root.value?.graphSlug === graphSlug) {
        return;
    }
    if (hasConditions.value) {
        pendingGraphSlug.value = graphSlug;
        return;
    }
    changeModel(graphSlug);
}

function onConfirmGraphChange(): void {
    if (pendingGraphSlug.value) {
        changeModel(pendingGraphSlug.value);
    }
    pendingGraphSlug.value = null;
}

// The page searches the new model straight away, as it does for the model
// picked when it opens
function changeModel(graphSlug: string): void {
    queryBuilder.startQuery(graphSlug);
    emit(CHANGE_MODEL_EVENT);
}

function onCancelGraphChange(): void {
    pendingGraphSlug.value = null;
}
</script>

<template>
    <section class="query-builder">
        <div class="query-builder-sentence">
            <span class="query-builder-word">
                {{
                    $pgettext(
                        "Sentence: 'Find [resource model] where [ALL/ANY] of these conditions match:'",
                        "Find",
                    )
                }}
            </span>
            <Select
                class="query-builder-model-select"
                option-label="label"
                option-value="value"
                :model-value="root?.graphSlug ?? null"
                :options="resourceModelOptions"
                :filter="true"
                :auto-filter-focus="true"
                :placeholder="$gettext('Select a resource model')"
                :aria-label="$gettext('Resource model')"
                @update:model-value="onSelectGraph"
            />
            <template v-if="root">
                <span class="query-builder-word">
                    {{
                        $pgettext(
                            "Sentence: 'Find [resource model] where [ALL/ANY] of these conditions match:'",
                            "where",
                        )
                    }}
                </span>
                <QueryLogicSelect
                    :container-id="root.id"
                    :logic="root.logic"
                    :aria-label="$gettext('Match all or any conditions')"
                />
                <span class="query-builder-word">
                    {{
                        $pgettext(
                            "Sentence: 'Find [resource model] where [ALL/ANY] of these conditions match:'",
                            "of these conditions match:",
                        )
                    }}
                </span>
            </template>
        </div>

        <Message
            v-if="pendingGraphSlug"
            class="query-builder-confirm-message"
            severity="warn"
            :closable="false"
        >
            <div class="query-builder-confirm">
                <span>
                    {{
                        $gettext(
                            "Changing to %{model} clears the current conditions.",
                            { model: pendingGraphName },
                        )
                    }}
                </span>
                <Button
                    class="query-builder-confirm-change"
                    size="small"
                    :label="$gettext('Change model')"
                    @click="onConfirmGraphChange"
                />
                <Button
                    class="query-builder-confirm-cancel"
                    size="small"
                    severity="secondary"
                    variant="outlined"
                    :label="$gettext('Cancel')"
                    @click="onCancelGraphChange"
                />
            </div>
        </Message>

        <template v-if="root">
            <QueryItemList
                :container-id="root.id"
                :items="root.items"
                :logic="root.logic"
                :depth="0"
            />
            <QueryAddButtons :container-id="root.id" />
        </template>
        <span
            v-else
            class="query-builder-hint"
        >
            <i
                aria-hidden="true"
                class="pi pi-info-circle"
            />
            <span>
                {{
                    $gettext(
                        "Select a resource model above to start building your query.",
                    )
                }}
            </span>
        </span>

        <div class="query-builder-footer">
            <div class="query-builder-actions">
                <Button
                    icon="pi pi-search"
                    :label="$gettext('Search')"
                    :loading="isSearching"
                    :disabled="!root || isSearching"
                    @click="emit(SEARCH_EVENT)"
                />
                <Tag
                    v-if="hasUnsearchedChanges"
                    severity="warn"
                    :value="$gettext('Not yet searched')"
                />
                <span
                    class="query-builder-describe-wrapper"
                    :title="describeDisabledReason"
                >
                    <Button
                        class="query-builder-describe"
                        icon="pi pi-comment"
                        severity="secondary"
                        variant="outlined"
                        :label="$gettext('Describe Query')"
                        :disabled="!prunedPayload"
                        :aria-describedby="
                            prunedPayload ? undefined : EMPTY_HINT_ID
                        "
                        @click="emit(DESCRIBE_EVENT)"
                    />
                </span>
                <Button
                    class="query-builder-clear"
                    severity="secondary"
                    variant="text"
                    :label="$gettext('Clear all')"
                    :disabled="!root"
                    @click="emit(CLEAR_ALL_EVENT)"
                />
                <span
                    v-if="!description"
                    :id="EMPTY_HINT_ID"
                    class="query-builder-empty-hint"
                >
                    {{
                        $gettext(
                            "Add a condition above to narrow the search and describe the query.",
                        )
                    }}
                </span>
            </div>
            <!-- Below the buttons, left-aligned, so a long query reads as a
                 paragraph rather than a narrow right-aligned column. -->
            <p
                v-if="description"
                class="query-builder-description"
            >
                {{ description }}
            </p>
        </div>
    </section>
</template>

<style scoped>
.query-builder {
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    gap: 1.6rem;
    max-block-size: var(--arches-search-query-builder-max-height);
    overflow-y: auto;
    padding: 2rem 2.4rem 2.2rem;
    border-block-end: 0.2rem solid var(--arches-search-query-builder-border);
    background: var(--arches-search-query-builder-bg);
    /* The theme's ToggleButton/SelectButton track matches the dark-mode panel
       and condition cards, so give the ALL/ANY and NOT toggles their own
       track and selected-pill colors. */
    --p-togglebutton-background: var(--arches-search-query-toggle-bg);
    --p-togglebutton-checked-background: var(--arches-search-query-toggle-bg);
    --p-togglebutton-hover-background: var(--arches-search-query-toggle-bg);
    --p-togglebutton-border-color: var(--arches-search-query-toggle-bg);
    --p-togglebutton-checked-border-color: var(--arches-search-query-toggle-bg);
    --p-togglebutton-content-checked-background: var(
        --arches-search-query-toggle-checked-bg
    );
}

.query-builder .query-builder-sentence {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
}

.query-builder .query-builder-word {
    color: var(--arches-search-query-builder-word);
    font-size: 1.6rem;
    font-weight: 600;
    white-space: nowrap;
}

.query-builder .query-builder-model-select {
    min-inline-size: 22rem;
}

.query-builder .query-builder-confirm-message {
    align-self: flex-start;
    max-inline-size: 100%;
    color: var(--arches-search-warn-message-text);
}

.query-builder .query-builder-confirm-message :deep(.p-message-content),
.query-builder .query-builder-confirm-message :deep(.p-message-text) {
    font-size: 1.2rem;
}

.query-builder .query-builder-confirm {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
}

.query-builder .query-builder-confirm :deep(.p-button) {
    border-radius: 0.2rem;
    font-size: 1.2rem;
}

.query-builder .query-builder-confirm .query-builder-confirm-change {
    border-color: var(--p-primary-color);
    background: var(--p-primary-color);
    color: var(--p-primary-contrast-color);
}

.query-builder
    .query-builder-confirm
    .query-builder-confirm-change:not(:disabled):hover {
    border-color: var(--p-primary-hover-color);
    background: var(--p-primary-hover-color);
    color: var(--p-primary-contrast-color);
}

.query-builder .query-builder-confirm .query-builder-confirm-cancel {
    border-color: var(--arches-search-chip-border);
    background: var(--arches-search-card-bg);
    color: var(--arches-search-sec-btn-text);
}

.query-builder
    .query-builder-confirm
    .query-builder-confirm-cancel:not(:disabled):hover {
    border-color: var(--arches-search-chip-border);
    background: var(--arches-search-sec-btn-hover-bg);
    color: var(--p-text-color);
}

.query-builder .query-builder-hint {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    color: var(--p-text-muted-color);
    font-size: 1.3rem;
}

.query-builder .query-builder-footer {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    padding-block-start: 1.6rem;
    border-block-start: 0.1rem solid var(--arches-search-query-builder-border);
}

.query-builder .query-builder-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem;
}

.query-builder .query-builder-actions :deep(.p-button) {
    border-radius: 0.2rem;
    font-size: 1.2rem;
}

.query-builder .query-builder-actions .query-builder-describe-wrapper {
    display: inline-flex;
}

.query-builder
    .query-builder-actions
    .query-builder-describe:not(:disabled):hover {
    border-color: var(--p-primary-color);
    background: var(--arches-search-primary-muted-bg);
    color: var(--p-primary-color);
}

.query-builder
    .query-builder-actions
    .query-builder-clear:not(:disabled):hover {
    background: var(--arches-search-query-negate-bg);
    color: var(--arches-search-query-negate-text);
}

.query-builder .query-builder-actions .p-tag-warn {
    padding: 0.6rem 1rem;
    border-radius: 0.2rem;
    font-size: 1.2rem;
    font-weight: 600;
}

.query-builder .query-builder-empty-hint {
    margin-inline-start: auto;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.query-builder .query-builder-description {
    margin: 0;
    color: var(--arches-search-query-builder-word);
    font-size: 1.2rem;
    font-style: italic;
    line-height: 1.5;
}
</style>
