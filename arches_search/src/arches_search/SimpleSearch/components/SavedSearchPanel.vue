<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Checkbox from "openvue/checkbox";
import InputText from "openvue/inputtext";
import Select from "openvue/select";
import Textarea from "openvue/textarea";

import SidePanelHeader from "@/arches_search/SimpleSearch/components/SidePanelHeader.vue";

import { useToast } from "openvue/usetoast";
import {
    createSavedSearch,
    getSavedSearches,
    deleteSavedSearch,
    updateSavedSearch,
} from "@/arches_search/SimpleSearch/api.ts";
import { hasAdvancedQuery } from "@/arches_search/SearchLanding/saved-searches.ts";
import { ADVANCED_QUERY_KEY } from "@/arches_search/SimpleSearch/types.ts";

import type {
    SavedSearch,
    SavedSearchChanges,
    SavedSearchPanelTab,
    SearchDefinition,
    SortOption,
} from "@/arches_search/SimpleSearch/types.ts";

const SAVE_TAB = "save" as const;
const MINE_TAB = "mine" as const;
const SHARED_TAB = "shared" as const;

const SORT_A_TO_Z = "aToZ" as const;
const SORT_Z_TO_A = "zToA" as const;
const SORT_NEWEST = "newest" as const;
const SORT_OLDEST = "oldest" as const;

const RUN_QUERY_EVENT = "run-query" as const;
const CLOSE_EVENT = "close" as const;
const SEARCH_SAVED_EVENT = "search-saved" as const;

const SAVE_NAME_INPUT_ID = "save-search-name";
const EDIT_NAME_ID_PREFIX = "saved-search-edit-name-";
const EDIT_BUTTON_ID_PREFIX = "saved-search-edit-button-";

interface PanelTabOption {
    value: SavedSearchPanelTab;
    label: string;
}

export interface SearchSavedEvent {
    name: string;
    description: string;
    definition: SearchDefinition;
}

type SavedSearchSortValue =
    | typeof SORT_A_TO_Z
    | typeof SORT_Z_TO_A
    | typeof SORT_NEWEST
    | typeof SORT_OLDEST;

const {
    shouldShowHeader = true,
    shouldShowSaveTab = true,
    definitionToSave = null,
    onlyAdvancedQueries = false,
    showsAdvancedTag = false,
    initialTab = null,
    title = null,
} = defineProps<{
    shouldShowHeader?: boolean;
    shouldShowSaveTab?: boolean;
    definitionToSave?: SearchDefinition | null;
    // Advanced Search can only run searches that hold an advanced query
    onlyAdvancedQueries?: boolean;
    showsAdvancedTag?: boolean;
    // The tab to open on; by default Save this search when it is shown
    initialTab?: SavedSearchPanelTab | null;
    // The header's title; by default Save Search
    title?: string | null;
}>();

const emit = defineEmits<{
    (
        event: typeof RUN_QUERY_EVENT,
        queryDefinition: Record<string, unknown>,
        searchName: string,
        searchDescription: string,
    ): void;
    (event: typeof CLOSE_EVENT): void;
    (event: typeof SEARCH_SAVED_EVENT, payload: SearchSavedEvent): void;
}>();

const { $gettext, interpolate } = useGettext();
const toast = useToast();

const activeTab = ref<SavedSearchPanelTab>(
    initialTab ?? (shouldShowSaveTab ? SAVE_TAB : MINE_TAB),
);
const filterText = ref("");
const sortValue = ref<SavedSearchSortValue>(SORT_NEWEST);
const searches = ref<SavedSearch[]>([]);
const isLoading = ref(false);

const saveSearchName = ref("");
const saveSearchDescription = ref("");
const isSaving = ref(false);
const editingId = ref<string | null>(null);
const editName = ref("");
const editDescription = ref("");
const replacesQuery = ref(false);
const isSavingEdit = ref(false);

// The tabs, styled as the segmented options of the Saved Searches tab on
// the search landing pages
const tabOptions = computed<PanelTabOption[]>(() => [
    ...(shouldShowSaveTab
        ? [
              {
                  value: SAVE_TAB,
                  label: $gettext("Save this search"),
              },
          ]
        : []),
    {
        value: MINE_TAB,
        label: $gettext("Saved Searches"),
    },
    {
        value: SHARED_TAB,
        label: $gettext("Shared Searches"),
    },
]);

// Advanced Search lists only advanced searches, so replacing a query there
// must keep one: with no conditions there is no advanced query to save.
const needsConditionsToReplaceQuery = computed<boolean>(
    () =>
        onlyAdvancedQueries &&
        definitionToSave !== null &&
        !(ADVANCED_QUERY_KEY in definitionToSave.queries),
);
const canReplaceQuery = computed<boolean>(
    () => definitionToSave !== null && !needsConditionsToReplaceQuery.value,
);
const editedSearch = computed<SavedSearch | undefined>(() =>
    searches.value.find(
        (savedSearch) => savedSearch.savedsearchid === editingId.value,
    ),
);
const editChanges = computed<SavedSearchChanges>(() => {
    const search = editedSearch.value;
    const changes: SavedSearchChanges = {};
    if (!search) {
        return changes;
    }
    const name = editName.value.trim();
    const description = editDescription.value.trim();
    if (name !== search.name) {
        changes.name = name;
    }
    if (description !== (search.description ?? "")) {
        changes.description = description;
    }
    if (replacesQuery.value && canReplaceQuery.value && definitionToSave) {
        changes.query_definition = definitionToSave;
    }
    return changes;
});
const isEditSaveDisabled = computed<boolean>(
    () =>
        isSavingEdit.value ||
        editName.value.trim() === "" ||
        Object.keys(editChanges.value).length === 0,
);

const isSaveDisabled = computed<boolean>(
    () =>
        isSaving.value ||
        saveSearchName.value.trim() === "" ||
        definitionToSave === null,
);

const sortOptions: SortOption[] = [
    { label: $gettext("Sort A to Z"), value: SORT_A_TO_Z },
    { label: $gettext("Sort Z to A"), value: SORT_Z_TO_A },
    { label: $gettext("Newest first"), value: SORT_NEWEST },
    { label: $gettext("Oldest first"), value: SORT_OLDEST },
];

watchEffect(async () => {
    await loadSearches();
});

// Choosing the save tab puts the cursor in the name box; flush "post" waits
// until the form is in the DOM. onMounted covers a panel that opens on it.
watch(activeTab, focusSaveNameWhenShown, { flush: "post" });

watch(sortValue, () => {
    searches.value = sortSearches(searches.value);
});

onMounted(focusSaveNameWhenShown);

function focusSaveNameWhenShown(): void {
    if (activeTab.value === SAVE_TAB) {
        document.getElementById(SAVE_NAME_INPUT_ID)?.focus();
    }
}

async function onSaveSearch(): Promise<void> {
    const name = saveSearchName.value.trim();
    if (!name || !definitionToSave) {
        return;
    }

    isSaving.value = true;
    try {
        await createSavedSearch(
            name,
            saveSearchDescription.value.trim(),
            definitionToSave,
        );
        const description = saveSearchDescription.value.trim();
        saveSearchName.value = "";
        saveSearchDescription.value = "";
        emit(SEARCH_SAVED_EVENT, {
            name,
            description,
            definition: definitionToSave,
        });
        toast.add({
            severity: "success",
            life: 3000,
            summary: $gettext("Search saved"),
        });
        if (activeTab.value === MINE_TAB) {
            await loadSearches();
        }
    } catch (error) {
        toast.add({
            severity: "error",
            life: 5000,
            summary: $gettext("Failed to save search"),
            detail: (error as Error).message,
        });
    } finally {
        isSaving.value = false;
    }
}

async function loadSearches(): Promise<void> {
    if (activeTab.value === SAVE_TAB) return;

    isLoading.value = true;
    try {
        const results = await getSavedSearches(
            activeTab.value,
            filterText.value,
        );
        const searchesInScope = onlyAdvancedQueries
            ? results.filter(hasAdvancedQuery)
            : results;
        searches.value = sortSearches(searchesInScope);
    } catch {
        searches.value = [];
    } finally {
        isLoading.value = false;
    }
}

function sortSearches(items: SavedSearch[]): SavedSearch[] {
    const sorted = [...items];
    switch (sortValue.value) {
        case SORT_Z_TO_A:
            sorted.sort((left, right) => right.name.localeCompare(left.name));
            break;
        case SORT_NEWEST:
            sorted.sort(
                (left, right) =>
                    new Date(right.created_at).getTime() -
                    new Date(left.created_at).getTime(),
            );
            break;
        case SORT_OLDEST:
            sorted.sort(
                (left, right) =>
                    new Date(left.created_at).getTime() -
                    new Date(right.created_at).getTime(),
            );
            break;
        default:
            sorted.sort((left, right) => left.name.localeCompare(right.name));
    }
    return sorted;
}

function startEditing(search: SavedSearch): void {
    editingId.value = search.savedsearchid;
    editName.value = search.name;
    editDescription.value = search.description ?? "";
    replacesQuery.value = false;
    void nextTick(() => {
        document
            .getElementById(`${EDIT_NAME_ID_PREFIX}${search.savedsearchid}`)
            ?.focus();
    });
}

function stopEditing(): void {
    const savedsearchid = editingId.value;
    editingId.value = null;
    // The form is gone, so return focus to the Edit button that opened it
    void nextTick(() => {
        document
            .getElementById(`${EDIT_BUTTON_ID_PREFIX}${savedsearchid}`)
            ?.focus();
    });
}

async function onSaveEdit(): Promise<void> {
    const search = editedSearch.value;
    if (!search || isEditSaveDisabled.value) {
        return;
    }
    isSavingEdit.value = true;
    try {
        const updatedSearch = await updateSavedSearch(
            search.savedsearchid,
            editChanges.value,
        );
        searches.value = searches.value.map((savedSearch) =>
            savedSearch.savedsearchid === search.savedsearchid
                ? { ...savedSearch, ...updatedSearch }
                : savedSearch,
        );
        stopEditing();
        toast.add({
            severity: "success",
            life: 3000,
            summary: $gettext("Saved search updated"),
            detail: interpolate($gettext("“%{name}” was saved."), {
                name: updatedSearch.name,
            }),
        });
    } catch (error) {
        toast.add({
            severity: "error",
            life: 5000,
            summary: $gettext("Failed to update search"),
            detail: (error as Error).message,
        });
    } finally {
        isSavingEdit.value = false;
    }
}

async function onDelete(search: SavedSearch): Promise<void> {
    try {
        await deleteSavedSearch(search.savedsearchid);
        searches.value = searches.value.filter(
            (savedSearch) => savedSearch.savedsearchid !== search.savedsearchid,
        );
    } catch (error) {
        toast.add({
            severity: "error",
            life: 5000,
            summary: $gettext("Failed to delete search"),
            detail: (error as Error).message,
        });
    }
}

function formatDate(isoDateString: string): string {
    const date = new Date(isoDateString);
    return date.toLocaleString();
}

function isDynamicQuery(search: SavedSearch): boolean {
    const queryDefinition = search.query_definition;
    return (
        queryDefinition != null &&
        ("groups" in queryDefinition || "terms" in queryDefinition)
    );
}

function queryTypeIconClasses(search: SavedSearch): string[] {
    if (isDynamicQuery(search)) {
        return ["pi", "pi-bolt", "chip-live"];
    }
    return ["pi", "pi-database", "chip-snapshot"];
}

function queryTypeLabel(search: SavedSearch): string {
    if (isDynamicQuery(search)) {
        return $gettext("Dynamic query");
    }
    return $gettext("Saved Results");
}
</script>

<template>
    <div class="saved-search-panel">
        <SidePanelHeader
            v-if="shouldShowHeader"
            icon="pi pi-bookmark-fill"
            :title="title ?? $gettext('Save Search')"
            @close="emit(CLOSE_EVENT)"
        />

        <div class="panel-tabs">
            <div
                class="panel-tab-group"
                role="tablist"
                :aria-label="$gettext('Save or find saved searches')"
            >
                <button
                    v-for="tabOption in tabOptions"
                    :key="tabOption.value"
                    class="panel-tab"
                    role="tab"
                    type="button"
                    :aria-selected="activeTab === tabOption.value"
                    @click="activeTab = tabOption.value"
                >
                    <span>{{ tabOption.label }}</span>
                </button>
            </div>
        </div>

        <div
            v-if="activeTab === SAVE_TAB"
            class="save-form"
        >
            <p class="save-form-hint">
                {{
                    $gettext(
                        "Give this search a name to save it to your account.",
                    )
                }}
            </p>
            <div class="save-form-field">
                <label
                    :for="SAVE_NAME_INPUT_ID"
                    class="save-form-label"
                >
                    {{ $gettext("Search name") }}
                </label>
                <InputText
                    :id="SAVE_NAME_INPUT_ID"
                    v-model="saveSearchName"
                    class="save-form-input"
                    :fluid="true"
                    @keydown.enter="onSaveSearch"
                />
            </div>
            <div class="save-form-field">
                <label
                    for="save-search-description"
                    class="save-form-label"
                >
                    {{ $gettext("Description") }}
                </label>
                <Textarea
                    id="save-search-description"
                    v-model="saveSearchDescription"
                    class="save-form-input"
                    rows="3"
                    :fluid="true"
                />
            </div>
            <div class="save-form-actions">
                <Button
                    class="save-btn"
                    icon="pi pi-check"
                    :label="$gettext('Save')"
                    :loading="isSaving"
                    :disabled="isSaveDisabled"
                    @click="onSaveSearch"
                />
            </div>
        </div>

        <template v-else>
            <div class="panel-controls">
                <InputText
                    v-model="filterText"
                    class="filter-input"
                    :placeholder="$gettext('Find...')"
                    :fluid="true"
                />
                <div class="sort-row">
                    <Select
                        v-model="sortValue"
                        option-label="label"
                        option-value="value"
                        class="sort-select"
                        overlay-class="saved-search-sort-overlay"
                        variant="filled"
                        :options="sortOptions"
                    />
                </div>
            </div>

            <div class="panel-list">
                <div
                    v-if="isLoading"
                    class="panel-empty"
                >
                    {{ $gettext("Loading...") }}
                </div>
                <div
                    v-else-if="searches.length === 0"
                    class="panel-empty"
                >
                    {{
                        onlyAdvancedQueries
                            ? $gettext("No saved advanced searches found")
                            : $gettext("No saved searches found")
                    }}
                </div>
                <div
                    v-for="search in searches"
                    v-else
                    :key="search.savedsearchid"
                    class="saved-search-item"
                >
                    <div class="item-header">
                        <i
                            class="item-icon query-type-chip"
                            :class="queryTypeIconClasses(search)"
                        />
                        <span class="item-name">{{ search.name }}</span>
                        <span
                            v-if="showsAdvancedTag && hasAdvancedQuery(search)"
                            class="item-advanced-tag"
                        >
                            <i class="pi pi-sliders-h" />
                            <span>{{ $gettext("Advanced") }}</span>
                        </span>
                    </div>
                    <div class="item-meta">
                        <span class="item-type">
                            {{ queryTypeLabel(search) }}
                        </span>
                        <span class="item-date">
                            {{ $gettext("Saved:") }}
                            {{ formatDate(search.created_at) }}
                        </span>
                    </div>
                    <p
                        v-if="search.description"
                        class="item-description"
                    >
                        {{ search.description }}
                    </p>
                    <p
                        v-else
                        class="item-description item-no-description"
                    >
                        {{ $gettext("No description provided") }}
                    </p>
                    <form
                        v-if="editingId === search.savedsearchid"
                        class="item-edit"
                        :aria-label="
                            interpolate($gettext('Edit %{name}'), {
                                name: search.name,
                            })
                        "
                        @submit.prevent="onSaveEdit"
                        @keydown.esc.stop="stopEditing"
                    >
                        <div class="save-form-field">
                            <label
                                class="save-form-label"
                                :for="`${EDIT_NAME_ID_PREFIX}${search.savedsearchid}`"
                            >
                                {{ $gettext("Search name") }}
                            </label>
                            <InputText
                                :id="`${EDIT_NAME_ID_PREFIX}${search.savedsearchid}`"
                                v-model="editName"
                                class="save-form-input"
                                :fluid="true"
                                :invalid="editName.trim() === ''"
                            />
                        </div>
                        <div class="save-form-field">
                            <label
                                class="save-form-label"
                                :for="`saved-search-edit-description-${search.savedsearchid}`"
                            >
                                {{ $gettext("Description") }}
                            </label>
                            <Textarea
                                :id="`saved-search-edit-description-${search.savedsearchid}`"
                                v-model="editDescription"
                                class="save-form-input"
                                rows="3"
                                :fluid="true"
                            />
                        </div>
                        <div
                            v-if="isDynamicQuery(search)"
                            class="item-edit-replace"
                        >
                            <Checkbox
                                v-model="replacesQuery"
                                :input-id="`saved-search-edit-replace-${search.savedsearchid}`"
                                :binary="true"
                                :disabled="!canReplaceQuery"
                                :aria-describedby="
                                    needsConditionsToReplaceQuery
                                        ? `saved-search-edit-replace-hint-${search.savedsearchid}`
                                        : undefined
                                "
                            />
                            <label
                                class="item-edit-replace-label"
                                :for="`saved-search-edit-replace-${search.savedsearchid}`"
                            >
                                {{
                                    $gettext(
                                        "Replace the saved query with the current search",
                                    )
                                }}
                            </label>
                        </div>
                        <p
                            v-if="
                                isDynamicQuery(search) &&
                                needsConditionsToReplaceQuery
                            "
                            :id="`saved-search-edit-replace-hint-${search.savedsearchid}`"
                            class="item-edit-hint"
                        >
                            {{
                                $gettext(
                                    "Add conditions to the current search to save it here.",
                                )
                            }}
                        </p>
                        <div class="item-edit-actions">
                            <Button
                                size="small"
                                class="action-btn"
                                type="button"
                                :label="$gettext('Cancel')"
                                :text="true"
                                :disabled="isSavingEdit"
                                @click="stopEditing"
                            />
                            <Button
                                icon="pi pi-check"
                                size="small"
                                class="action-btn action-save-edit"
                                type="submit"
                                :label="$gettext('Save')"
                                :loading="isSavingEdit"
                                :disabled="isEditSaveDisabled"
                            />
                        </div>
                    </form>
                    <div
                        v-else
                        class="item-actions"
                    >
                        <Button
                            v-if="isDynamicQuery(search)"
                            icon="pi pi-play"
                            icon-pos="left"
                            size="small"
                            class="action-btn"
                            :label="$gettext('Run query')"
                            :text="true"
                            @click="
                                emit(
                                    RUN_QUERY_EVENT,
                                    search.query_definition,
                                    search.name,
                                    search.description,
                                )
                            "
                        />
                        <Button
                            v-else
                            icon="pi pi-play"
                            icon-pos="left"
                            size="small"
                            class="action-btn"
                            :label="$gettext('Show results')"
                            :text="true"
                            :disabled="true"
                        />
                        <Button
                            v-if="activeTab === MINE_TAB"
                            :id="`${EDIT_BUTTON_ID_PREFIX}${search.savedsearchid}`"
                            icon="pi pi-pencil"
                            icon-pos="left"
                            size="small"
                            class="action-btn"
                            :label="$gettext('Edit')"
                            :aria-label="
                                interpolate($gettext('Edit %{name}'), {
                                    name: search.name,
                                })
                            "
                            :text="true"
                            @click="startEditing(search)"
                        />
                        <Button
                            v-if="activeTab === MINE_TAB"
                            icon="pi pi-times"
                            icon-pos="left"
                            size="small"
                            class="action-btn action-delete"
                            :label="$gettext('Delete')"
                            :text="true"
                            @click="onDelete(search)"
                        />
                    </div>
                </div>
            </div>
        </template>
    </div>
</template>

<style scoped>
.saved-search-panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    font-size: var(--p-arches-search-font-size);
    background: var(--arches-search-card-bg);
}

.panel-tabs {
    flex-shrink: 0;
    padding: 0.8rem 1.2rem;
}

.panel-tab-group {
    display: flex;
    padding: 0.3rem;
    border: 0.1rem solid var(--arches-search-card-border);
    border-radius: 0.4rem;
    background: var(--arches-search-card-bg);
}

.panel-tab {
    display: inline-flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-inline-size: 0;
    padding-block: 0.6rem;
    padding-inline: 0.8rem;
    border: none;
    border-radius: 0.2rem;
    background: transparent;
    color: var(--arches-search-sec-btn-text);
    font: inherit;
    font-size: 1.3rem;
    font-weight: 600;
    /* A narrow panel wraps a long label onto a second line rather than
       cutting it off */
    line-height: 1.3;
    text-align: center;
    cursor: pointer;
    transition:
        background-color 0.12s,
        color 0.12s;
}

.panel-tab:hover {
    background: var(--arches-search-primary-muted-bg);
    color: var(--p-primary-color);
}

.panel-tab:focus-visible {
    outline: 0.2rem solid var(--p-primary-color);
    outline-offset: 0.1rem;
}

.panel-tab[aria-selected="true"] {
    background: var(--p-primary-color);
    color: var(--p-primary-contrast-color);
}

.save-form {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    padding: 2rem;
    overflow-y: auto;
}

.save-form-hint {
    margin: 0;
    font-size: 1.3rem;
    color: var(--p-text-muted-color);
    line-height: 1.5;
}

.save-form-field {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
}

.save-form-label {
    font-size: 1.2rem;
    font-weight: 600;
    color: var(--p-text-muted-color);
    text-transform: uppercase;
    letter-spacing: 0.048rem;
}

:deep(.save-form-input .p-inputtext),
:deep(.save-form-input .p-textarea),
:deep(.save-form-input) {
    font-size: var(--p-arches-search-font-size);
}

.save-form-actions {
    display: flex;
    gap: 0.8rem;
}

.save-form-actions .save-btn.p-button {
    font-size: 1.2rem;
    border-radius: 0.2rem;
}

/* Every text box and dropdown in the panel */
.save-form-input,
.filter-input,
:deep(.sort-select) {
    border-radius: 0.2rem;
    font-size: 1.3rem;
}

.panel-controls {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.625rem 1rem 0.5rem;
    flex-shrink: 0;
    border-block-end: 0.125rem solid var(--p-content-border-color);
}

.filter-input {
    flex: 1;
    min-width: 0;
}

:deep(.filter-input .p-inputtext),
:deep(.filter-input) {
    font-size: 1.2rem;
}

.sort-row {
    display: flex;
    justify-content: flex-end;
    flex-shrink: 0;
}

:deep(.sort-select .p-select-label) {
    font-size: 1.2rem;
}

/* The option list is teleported to <body>, outside the scoped root */
:global(.saved-search-sort-overlay .p-select-option) {
    font-size: 1.2rem;
}

:deep(.sort-select) {
    flex-shrink: 0;
    border: none;
    box-shadow: none;
    background: transparent;
}

.panel-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 0.75rem 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.panel-empty {
    padding: 1.6rem;
    font-size: 1.3rem;
    text-align: center;
    color: var(--p-text-muted-color);
}

.saved-search-item {
    border: 0.15rem solid var(--p-content-border-color);
    border-radius: 0.5rem;
    padding: 0.625rem 0.75rem;
    background: var(--arches-search-query-builder-bg);
    display: flex;
    flex-direction: column;
    transition:
        border-color 0.12s,
        box-shadow 0.12s;
}

.saved-search-item:hover {
    border-color: var(--p-primary-color);
    box-shadow: var(--arches-search-item-hover-shadow);
}

.item-header {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin-block-end: 0.2rem;
}

.item-icon {
    color: var(--p-primary-color);
}

.item-icon.query-type-chip {
    font-size: 1rem;
    padding: 0.25rem;
    border-radius: var(--arches-search-radius-pill);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}

.item-icon.query-type-chip.chip-live {
    background: var(--arches-search-live-bg);
    color: var(--arches-search-live-text);
}

.item-icon.query-type-chip.chip-snapshot {
    background: var(--arches-search-highlight-bg);
    color: var(--arches-search-highlight-text);
}

.item-name {
    font-weight: 600;
    font-size: 1.4rem;
    color: var(--p-text-color);
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.item-advanced-tag {
    display: inline-flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.5rem;
    padding-block: 0.4rem;
    padding-inline: 1rem;
    border-radius: var(--arches-search-radius-pill);
    background: var(--arches-search-filter-attribute-bg);
    color: var(--arches-search-filter-attribute-text);
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
}

.item-advanced-tag .pi {
    font-size: 1rem;
}

.item-meta {
    display: flex;
    gap: 0.6rem;
    font-size: 1.36rem;
    color: var(--p-text-muted-color);
    margin-block-end: 0.2rem;
}

.item-description {
    margin: 0.2rem 0 0.4rem;
    font-size: 1.3rem;
    color: var(--p-text-muted-color);
}

.item-no-description {
    font-style: italic;
    font-size: 1.3rem;
    color: var(--p-text-muted-color);
}

.item-actions {
    display: flex;
    gap: 0.4rem;
    margin-block-start: 0.125rem;
}

/* Border, text and hover match the resource type chips in Simple Search */
.action-btn {
    font-size: 1.3rem;
    padding: 0.3rem 0.9rem;
    background: var(--p-content-background);
    border: 0.1rem solid var(--arches-search-chip-border);
    border-radius: 0.2rem;
    color: var(--arches-search-sec-btn-text);
    transition:
        background-color 0.12s,
        border-color 0.12s,
        color 0.12s;
}

/* The full border, not just its color: PrimeVue's own hover rule sets a 1px
   border that would otherwise replace this button's width. */
.saved-search-panel .action-btn:not(:disabled):hover {
    border: 0.1rem solid var(--p-primary-color);
    background: var(--p-content-background);
    color: var(--p-primary-color);
}

/* Delete turns red on hover: a light red background, with a red border and
   text that meet WCAG AA contrast on it */
.saved-search-panel .action-btn.action-delete:not(:disabled):hover {
    border-color: var(--arches-search-saved-search-delete-hover-text);
    background: var(--arches-search-saved-search-delete-bg);
    color: var(--arches-search-saved-search-delete-hover-text);
}

.item-edit {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    margin-block-start: 0.2rem;
    padding: 1rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.2rem;
    background: var(--p-content-background);
}

.item-edit .save-form-input {
    font-size: 1.3rem;
}

.item-edit .item-edit-replace {
    display: flex;
    align-items: center;
    gap: 0.8rem;
}

.item-edit .item-edit-replace-label {
    margin: 0;
    font-size: 1.3rem;
    font-weight: 400;
    color: var(--p-text-color);
}

.item-edit .item-edit-hint {
    margin: 0;
    font-size: 1.2rem;
    color: var(--p-text-muted-color);
}

.item-edit .item-edit-actions {
    display: flex;
    gap: 0.4rem;
}

.action-btn.action-save-edit {
    border: 0.1rem solid var(--p-primary-color);
    background: var(--p-primary-color);
    color: var(--p-primary-contrast-color);
}

.action-btn.action-save-edit:not(:disabled):hover {
    border: 0.1rem solid var(--p-primary-hover-color);
    background: var(--p-primary-hover-color);
    color: var(--p-primary-contrast-color);
}
</style>
