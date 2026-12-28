<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import { useGettext } from "vue3-gettext";
import { useRouter } from "vue-router";

import Button from "openvue/button";
import IconField from "openvue/iconfield";
import InputIcon from "openvue/inputicon";
import InputText from "openvue/inputtext";
import Paginator from "openvue/paginator";
import Select from "openvue/select";
import Skeleton from "openvue/skeleton";
import { useToast } from "openvue/usetoast";

import SavedSearchCard from "@/arches_search/SearchLanding/components/SavedSearchCard.vue";

import { routeNames } from "@/arches_search/routes.ts";
import {
    MINE_SCOPE,
    SHARED_SCOPE,
    useSavedSearches,
} from "@/arches_search/SearchLanding/composables/useSavedSearches.ts";
import {
    SORT_A_TO_Z,
    SORT_NEWEST,
    SORT_OLDEST,
    SORT_Z_TO_A,
    filterSavedSearches,
    hasAdvancedQuery,
    isDynamicQuery,
    sortSavedSearches,
} from "@/arches_search/SearchLanding/saved-searches.ts";
import { usePendingSearchStore } from "@/arches_search/stores/usePendingSearchStore.ts";

import type { SavedSearchScope } from "@/arches_search/SearchLanding/composables/useSavedSearches.ts";
import type { SavedSearchSortValue } from "@/arches_search/SearchLanding/saved-searches.ts";
import type { SavedSearch } from "@/arches_search/SimpleSearch/types.ts";

const RUN_SEARCH_EVENT = "run-search" as const;
const PLACEHOLDER_CARD_COUNT = 8;
// A multiple of 2, 3 and 4, so a full page fills the grid's last row.
const PAGE_SIZE = 12;
const ERROR_TOAST_LIFE_MILLISECONDS = 5000;

interface ScopeOption {
    value: SavedSearchScope;
    label: string;
    icon: string;
}

interface SortOption {
    value: SavedSearchSortValue;
    label: string;
}

export interface RunSearchEvent {
    queryDefinition: Record<string, unknown>;
    searchName: string;
}

// On Search Home a search runs in Simple Search. Advanced Search shows only
// the searches it can open, and runs them itself.
const { onlyAdvancedQueries = false, navigatesOnRun = true } = defineProps<{
    onlyAdvancedQueries?: boolean;
    navigatesOnRun?: boolean;
}>();

const emit = defineEmits<{
    (event: typeof RUN_SEARCH_EVENT, payload: RunSearchEvent): void;
}>();

const { $gettext, $ngettext, interpolate } = useGettext();
const router = useRouter();
const toast = useToast();
const { searchesByScope, isLoading, hasLoadError, removeSearch } =
    useSavedSearches();

const activeScope = ref<SavedSearchScope>(MINE_SCOPE);
const filterText = ref("");
const sortValue = ref<SavedSearchSortValue>(SORT_NEWEST);
const firstIndex = ref(0);
const summaryElement = useTemplateRef<HTMLElement>("summary");

const scopeOptions: ScopeOption[] = [
    { value: MINE_SCOPE, label: $gettext("My searches"), icon: "pi pi-user" },
    {
        value: SHARED_SCOPE,
        label: $gettext("Shared with me"),
        icon: "pi pi-users",
    },
];

const sortOptions: SortOption[] = [
    { value: SORT_A_TO_Z, label: $gettext("Name A to Z") },
    { value: SORT_Z_TO_A, label: $gettext("Name Z to A") },
    { value: SORT_NEWEST, label: $gettext("Newest first") },
    { value: SORT_OLDEST, label: $gettext("Oldest first") },
];

const searchesInScope = computed<Record<SavedSearchScope, SavedSearch[]>>(
    () => {
        if (!onlyAdvancedQueries) {
            return searchesByScope.value;
        }
        return {
            [MINE_SCOPE]:
                searchesByScope.value[MINE_SCOPE].filter(hasAdvancedQuery),
            [SHARED_SCOPE]:
                searchesByScope.value[SHARED_SCOPE].filter(hasAdvancedQuery),
        };
    },
);

const scopeSearches = computed<SavedSearch[]>(
    () => searchesInScope.value[activeScope.value],
);

const visibleSearches = computed<SavedSearch[]>(() =>
    sortSavedSearches(
        filterSavedSearches(scopeSearches.value, filterText.value),
        sortValue.value,
    ),
);

const pageSearches = computed<SavedSearch[]>(() =>
    visibleSearches.value.slice(firstIndex.value, firstIndex.value + PAGE_SIZE),
);

const hasMultiplePages = computed<boolean>(
    () => visibleSearches.value.length > PAGE_SIZE,
);

const trimmedFilterText = computed<string>(() => filterText.value.trim());

// A new list to page through gets a new paginator, starting on page 1. The
// paginator moves itself to its last page when the list gets shorter than
// the page it is on, which would undo going back to page 1.
const pagedListKey = computed<string>(() =>
    [activeScope.value, sortValue.value, filterText.value].join("\n"),
);

const isMineScope = computed<boolean>(() => activeScope.value === MINE_SCOPE);

const summary = computed<string>(() => {
    const total = scopeSearches.value.length;
    if (total === 0) {
        return "";
    }
    if (hasMultiplePages.value) {
        return pageRangeSummary();
    }
    if (trimmedFilterText.value) {
        return $ngettext(
            "%{shown} of %{total} search matches",
            "%{shown} of %{total} searches match",
            total,
            {
                shown: String(visibleSearches.value.length),
                total: String(total),
            },
        );
    }
    return $ngettext("%{total} search", "%{total} searches", total, {
        total: String(total),
    });
});

const otherScopeLabel = computed<string>(() =>
    isMineScope.value ? $gettext("Shared with me") : $gettext("My searches"),
);

watch([activeScope, filterText, sortValue], () => {
    firstIndex.value = 0;
});

// Deleting the only card on the last page would leave an empty page.
watch(
    () => visibleSearches.value.length,
    (searchCount) => {
        if (firstIndex.value >= searchCount) {
            const lastPage = Math.max(
                Math.ceil(searchCount / PAGE_SIZE) - 1,
                0,
            );
            firstIndex.value = lastPage * PAGE_SIZE;
        }
    },
);

function pageRangeSummary(): string {
    const shownCount = visibleSearches.value.length;
    const range = {
        first: String(firstIndex.value + 1),
        last: String(pageSearches.value.length + firstIndex.value),
        shown: String(shownCount),
        total: String(scopeSearches.value.length),
    };
    if (trimmedFilterText.value) {
        return $ngettext(
            "Showing %{first}–%{last} of %{shown} matching search (%{total} in all)",
            "Showing %{first}–%{last} of %{shown} matching searches (%{total} in all)",
            shownCount,
            range,
        );
    }
    return $ngettext(
        "Showing %{first}–%{last} of %{shown} search",
        "Showing %{first}–%{last} of %{shown} searches",
        shownCount,
        range,
    );
}

// Bring the top of the new page into view when the controls below it are used.
function onPageChange(): void {
    summaryElement.value?.scrollIntoView({ block: "nearest" });
}

function scopeCount(scope: SavedSearchScope): number {
    return searchesInScope.value[scope].length;
}

function clearFilter(): void {
    filterText.value = "";
}

function onRunSearch(search: SavedSearch): void {
    if (!navigatesOnRun) {
        emit(RUN_SEARCH_EVENT, {
            queryDefinition: search.query_definition,
            searchName: search.name,
        });
        return;
    }
    usePendingSearchStore().set({
        searchDefinition: search.query_definition,
        searchName: search.name,
        searchDescription: search.description,
    });
    router.push({ name: routeNames.simpleSearch });
}

async function onDeleteSearch(search: SavedSearch): Promise<void> {
    try {
        await removeSearch(search.savedsearchid);
    } catch (error) {
        toast.add({
            severity: "error",
            life: ERROR_TOAST_LIFE_MILLISECONDS,
            summary: $gettext("Failed to delete search"),
            detail: (error as Error).message,
        });
    }
}
</script>

<template>
    <div class="saved-searches-tab">
        <div class="saved-searches-toolbar">
            <div
                class="saved-searches-scope"
                role="tablist"
                :aria-label="$gettext('Which saved searches to show')"
            >
                <button
                    v-for="scopeOption in scopeOptions"
                    :key="scopeOption.value"
                    class="saved-searches-scope-option"
                    role="tab"
                    type="button"
                    :aria-selected="activeScope === scopeOption.value"
                    @click="activeScope = scopeOption.value"
                >
                    <i :class="scopeOption.icon" />
                    <span>{{ scopeOption.label }}</span>
                    <span class="saved-searches-scope-count">
                        {{ isLoading ? "…" : scopeCount(scopeOption.value) }}
                    </span>
                </button>
            </div>

            <IconField class="saved-searches-filter">
                <InputIcon class="pi pi-search" />
                <InputText
                    v-model="filterText"
                    class="saved-searches-filter-input"
                    :aria-label="$gettext('Filter saved searches')"
                    :fluid="true"
                    :placeholder="$gettext('Filter by name or description')"
                />
                <Button
                    v-if="filterText"
                    class="saved-searches-filter-clear"
                    icon="pi pi-times"
                    severity="secondary"
                    size="small"
                    type="button"
                    variant="text"
                    :aria-label="$gettext('Clear filter')"
                    @click="clearFilter"
                />
            </IconField>

            <Select
                v-model="sortValue"
                class="saved-searches-sort"
                overlay-class="saved-searches-sort-overlay"
                option-label="label"
                option-value="value"
                :aria-label="$gettext('Sort saved searches')"
                :options="sortOptions"
            />
        </div>

        <p
            ref="summary"
            class="saved-searches-summary"
            aria-live="polite"
        >
            {{ isLoading ? "" : summary }}
        </p>

        <div
            v-if="isLoading"
            class="saved-search-card-grid"
        >
            <div
                v-for="placeholderIndex in PLACEHOLDER_CARD_COUNT"
                :key="placeholderIndex"
                class="saved-search-placeholder"
            >
                <span class="saved-search-placeholder-header">
                    <Skeleton
                        size="3.8rem"
                        border-radius="0.9rem"
                    />
                    <span class="saved-search-placeholder-identity">
                        <Skeleton
                            width="14rem"
                            height="1.6rem"
                        />
                        <Skeleton
                            width="8rem"
                            height="1.2rem"
                        />
                    </span>
                </span>
                <Skeleton height="4.4rem" />
                <Skeleton
                    width="11rem"
                    height="2rem"
                    border-radius="10rem"
                />
            </div>
        </div>

        <div
            v-else-if="hasLoadError"
            class="saved-searches-empty"
            role="status"
        >
            <i class="pi pi-exclamation-triangle" />
            <h3 class="saved-searches-empty-title">
                {{ $gettext("Saved searches are unavailable") }}
            </h3>
        </div>

        <template v-else-if="visibleSearches.length > 0">
            <div class="saved-search-card-grid">
                <SavedSearchCard
                    v-for="search in pageSearches"
                    :key="search.savedsearchid"
                    :name="search.name"
                    :description="search.description"
                    :created-at="search.created_at"
                    :is-dynamic="isDynamicQuery(search)"
                    :owner-name="isMineScope ? null : search.creator.username"
                    :can-delete="isMineScope"
                    :filter-text="filterText"
                    @run="onRunSearch(search)"
                    @delete="onDeleteSearch(search)"
                />
            </div>

            <Paginator
                v-if="hasMultiplePages"
                :key="pagedListKey"
                v-model:first="firstIndex"
                class="saved-searches-paginator"
                template="PrevPageLink PageLinks NextPageLink"
                :rows="PAGE_SIZE"
                :total-records="visibleSearches.length"
                @page="onPageChange"
            />
        </template>

        <div
            v-else-if="trimmedFilterText"
            class="saved-searches-empty"
        >
            <i class="pi pi-filter-slash" />
            <h3 class="saved-searches-empty-title">
                {{
                    interpolate(
                        $gettext("No saved searches match “%{filter}”"),
                        { filter: trimmedFilterText },
                    )
                }}
            </h3>
            <p class="saved-searches-empty-text">
                {{
                    interpolate(
                        $gettext(
                            "Try a different word, or check %{otherScope}.",
                        ),
                        { otherScope: otherScopeLabel },
                    )
                }}
            </p>
            <Button
                type="button"
                :label="$gettext('Clear filter')"
                :link="true"
                @click="clearFilter"
            />
        </div>

        <div
            v-else-if="isMineScope"
            class="saved-searches-empty"
        >
            <i class="pi pi-bookmark" />
            <h3 class="saved-searches-empty-title">
                {{
                    onlyAdvancedQueries
                        ? $gettext(
                              "You haven't saved any advanced searches yet",
                          )
                        : $gettext("You haven't saved any searches yet")
                }}
            </h3>
            <p class="saved-searches-empty-text">
                {{
                    onlyAdvancedQueries
                        ? $gettext(
                              "Build a query, run it, then save it from the results toolbar. Searches saved from Simple Search without an advanced query open from Search Home.",
                          )
                        : $gettext(
                              "Run a search, then save it from the results toolbar. Saved searches show up here so you can run them again in one click.",
                          )
                }}
            </p>
        </div>

        <div
            v-else
            class="saved-searches-empty"
        >
            <i class="pi pi-users" />
            <h3 class="saved-searches-empty-title">
                {{ $gettext("Nothing has been shared with you yet") }}
            </h3>
            <p class="saved-searches-empty-text">
                {{
                    $gettext(
                        "Searches that other people share with you, or with a group you belong to, will show up here.",
                    )
                }}
            </p>
        </div>
    </div>
</template>

<style scoped>
.saved-searches-tab {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
}

.saved-searches-tab .saved-searches-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.2rem;
}

.saved-searches-tab .saved-searches-scope {
    display: inline-flex;
    padding: 0.3rem;
    border: 0.1rem solid var(--arches-search-card-border);
    border-radius: 0.4rem;
    background: var(--arches-search-card-bg);
}

.saved-searches-tab .saved-searches-scope-option {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
    padding-block: 0.6rem;
    padding-inline: 1.4rem;
    border: none;
    border-radius: 0.2rem;
    background: transparent;
    color: var(--arches-search-sec-btn-text);
    font: inherit;
    font-size: 1.3rem;
    font-weight: 600;
    cursor: pointer;
}

.saved-searches-tab .saved-searches-scope-option .pi {
    font-size: 1.2rem;
}

.saved-searches-tab .saved-searches-scope-option:hover {
    background: var(--arches-search-primary-muted-bg);
    color: var(--p-primary-color);
}

.saved-searches-tab .saved-searches-scope-option:focus-visible {
    outline: 0.2rem solid var(--p-primary-color);
    outline-offset: 0.1rem;
}

.saved-searches-tab .saved-searches-scope-option[aria-selected="true"] {
    background: var(--p-primary-color);
    color: var(--p-primary-contrast-color);
}

.saved-searches-tab .saved-searches-scope-count {
    min-inline-size: 2rem;
    padding-block: 0.1rem;
    padding-inline: 0.6rem;
    border-radius: var(--arches-search-radius-pill);
    background: var(--arches-search-primary-muted-bg);
    font-size: 1.1rem;
    font-weight: 700;
    text-align: center;
}

.saved-searches-tab
    .saved-searches-scope-option[aria-selected="true"]
    .saved-searches-scope-count {
    background: color-mix(
        in srgb,
        var(--p-primary-contrast-color) 22%,
        transparent
    );
}

.saved-searches-tab .saved-searches-filter {
    flex: 1 1 24rem;
    max-inline-size: 42rem;
    margin-inline-start: auto;
}

.saved-searches-tab .saved-searches-filter-input {
    padding-inline-end: 3.2rem;
    border-radius: 0.2rem;
    font-size: 1.3rem;
}

.saved-searches-tab .saved-searches-filter-clear {
    position: absolute;
    inset-block-start: 50%;
    inset-inline-end: 0.4rem;
    transform: translateY(-50%);
    border-radius: 0.2rem;
}

.saved-searches-tab .saved-searches-sort {
    border-radius: 0.2rem;
}

.saved-searches-tab .saved-searches-sort :deep(.p-select-label) {
    font-size: 1.3rem;
}

/* The option list is teleported to <body>, outside the scoped root */
:global(.saved-searches-sort-overlay .p-select-option) {
    font-size: 1.2rem;
}

.saved-searches-tab .saved-searches-summary {
    margin: 0;
    min-block-size: 1.6rem;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.saved-searches-tab .saved-search-card-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(28rem, 1fr));
    gap: 1.2rem;
}

.saved-searches-tab .saved-searches-paginator :deep(.p-paginator) {
    padding: 0;
    background: transparent;
}

.saved-searches-tab .saved-search-placeholder {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding-block: 1.6rem 1.8rem;
    padding-inline: 1.8rem;
    border: 0.15rem solid var(--arches-search-card-border);
    border-radius: var(--arches-search-model-card-radius);
    background: var(--arches-search-card-bg);
}

.saved-searches-tab .saved-search-placeholder-header {
    display: flex;
    align-items: center;
    gap: 1.2rem;
}

.saved-searches-tab .saved-search-placeholder-identity {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.saved-searches-tab .saved-searches-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.8rem;
    padding-block: 4.8rem;
    padding-inline: 2rem;
    color: var(--p-text-muted-color);
    text-align: center;
}

.saved-searches-tab .saved-searches-empty .pi {
    color: var(--p-primary-color);
    font-size: 2.4rem;
}

.saved-searches-tab .saved-searches-empty-title {
    margin: 0;
    color: var(--p-text-color);
    font-size: 1.5rem;
}

.saved-searches-tab .saved-searches-empty-text {
    max-inline-size: 42rem;
    margin: 0;
    font-size: 1.3rem;
    line-height: 1.5;
}

@media (max-width: 40rem) {
    .saved-searches-tab .saved-searches-filter {
        margin-inline-start: 0;
        max-inline-size: none;
    }
}
</style>
