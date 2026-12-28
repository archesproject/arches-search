<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";
import Tag from "openvue/tag";

import type { SummaryRow } from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/search-summary.ts";

// Rows past this many fold behind "+N more"
const VISIBLE_ROW_COUNT = 3;
const CLEAR_FILTERS_EVENT = "clear-filters" as const;
const SAVE_SEARCH_EVENT = "save-search" as const;
const OPEN_SEARCH_LIBRARY_EVENT = "open-search-library" as const;

const {
    kind,
    title,
    description = null,
    isDescriptionPlaceholder = false,
    resultCount,
    previousResultCount = null,
    changesNote = null,
    rows,
    canClearFilters,
} = defineProps<{
    kind: string;
    title: string;
    description?: string | null;
    isDescriptionPlaceholder?: boolean;
    resultCount: number;
    previousResultCount?: number | null;
    changesNote?: string | null;
    rows: SummaryRow[];
    canClearFilters: boolean;
}>();

const emit = defineEmits<{
    (event: typeof CLEAR_FILTERS_EVENT): void;
    (event: typeof SAVE_SEARCH_EVENT): void;
    (event: typeof OPEN_SEARCH_LIBRARY_EVENT): void;
}>();

const { $gettext, $ngettext, current } = useGettext();
const rowListId = useId();

const isExpanded = ref(false);

const countFormatter = computed(() => new Intl.NumberFormat(current));

const resultCountText = computed<string>(() =>
    $ngettext("%{count} result", "%{count} results", resultCount, {
        count: countFormatter.value.format(resultCount),
    }),
);

const countChangeText = computed<string | null>(() => {
    if (previousResultCount === null || previousResultCount === resultCount) {
        return null;
    }
    const values = { count: countFormatter.value.format(previousResultCount) };
    if (resultCount < previousResultCount) {
        return $gettext("narrowed from %{count}", values);
    }
    return $gettext("up from %{count}", values);
});

const hiddenRowCount = computed<number>(() =>
    Math.max(0, rows.length - VISIBLE_ROW_COUNT),
);

const shownRows = computed<SummaryRow[]>(() => {
    if (isExpanded.value) {
        return rows;
    }
    return rows.slice(0, VISIBLE_ROW_COUNT);
});

const toggleRowsLabel = computed<string>(() => {
    if (isExpanded.value) {
        return $gettext("Show fewer");
    }
    return $ngettext("+%{count} more", "+%{count} more", hiddenRowCount.value, {
        count: String(hiddenRowCount.value),
    });
});

function onToggleRows(): void {
    isExpanded.value = !isExpanded.value;
}
</script>

<template>
    <section
        class="your-search-card"
        :aria-label="$gettext('Your search')"
    >
        <h2 class="card-heading">
            <i
                class="pi pi-search"
                aria-hidden="true"
            />
            <span>{{ $gettext("Your search") }}</span>
        </h2>

        <div class="identity">
            <span class="kind">{{ kind }}</span>
            <p class="title">{{ title }}</p>
            <p
                v-if="description"
                :class="[
                    'description',
                    { 'description-placeholder': isDescriptionPlaceholder },
                ]"
            >
                {{ description }}
            </p>
            <p
                class="count"
                aria-live="polite"
            >
                <strong>{{ resultCountText }}</strong>
                <span
                    v-if="countChangeText"
                    class="count-change"
                >
                    {{ countChangeText }}
                </span>
            </p>
        </div>

        <Message
            v-if="changesNote"
            class="changes-note"
            severity="warn"
            size="small"
        >
            <strong>{{ $gettext("Modified.") }}</strong>
            <span>{{ changesNote }}</span>
        </Message>

        <dl
            :id="rowListId"
            class="summary-rows"
        >
            <div
                v-for="row in shownRows"
                :key="row.id"
                class="summary-row"
                :class="{ 'summary-row-inactive': row.note }"
            >
                <dt class="summary-row-label">{{ row.label }}</dt>
                <dd class="summary-row-value">
                    <span>{{ row.value }}</span>
                    <Tag
                        v-if="row.isChanged"
                        class="summary-row-changed"
                        severity="warn"
                        :value="$gettext('Changed')"
                    />
                    <span
                        v-if="row.note"
                        class="summary-row-note"
                    >
                        {{ row.note }}
                    </span>
                </dd>
            </div>
        </dl>

        <Button
            v-if="hiddenRowCount > 0"
            class="toggle-rows"
            size="small"
            variant="text"
            :label="toggleRowsLabel"
            :aria-expanded="isExpanded"
            :aria-controls="rowListId"
            @click="onToggleRows"
        />

        <div class="actions">
            <Button
                class="action save-search"
                icon="pi pi-bookmark"
                :label="$gettext('Save search')"
                @click="emit(SAVE_SEARCH_EVENT)"
            />
            <Button
                class="action search-library"
                icon="pi pi-book"
                severity="secondary"
                variant="outlined"
                :label="$gettext('Search library')"
                @click="emit(OPEN_SEARCH_LIBRARY_EVENT)"
            />
            <Button
                v-if="canClearFilters"
                class="action clear-filters"
                severity="secondary"
                variant="text"
                :label="$gettext('Clear filters')"
                @click="emit(CLEAR_FILTERS_EVENT)"
            />
        </div>
    </section>
</template>

<style scoped>
.your-search-card {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
    padding: 1.6rem;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.6rem;
    background: var(--p-content-background);
}

.your-search-card .card-heading {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 700;
    letter-spacing: 0.06rem;
    text-transform: uppercase;
}

.your-search-card .card-heading .pi {
    font-size: 1.2rem;
}

.your-search-card .identity {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
}

.your-search-card .identity .kind {
    color: var(--p-primary-color);
    font-size: 1.2rem;
    font-weight: 600;
}

.your-search-card .identity .title {
    margin: 0;
    color: var(--p-text-color);
    font-size: 1.8rem;
    font-weight: 700;
    line-height: 1.3;
    overflow-wrap: anywhere;
}

.your-search-card .identity .description {
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.3rem;
    line-height: 1.45;
}

.your-search-card .identity .description.description-placeholder {
    font-style: italic;
}

.your-search-card .identity .count {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
    margin: 0;
    color: var(--p-text-color);
    font-size: 1.3rem;
}

.your-search-card .identity .count-change {
    color: var(--p-text-muted-color);
}

.your-search-card .identity .count-change::before {
    content: "·";
    margin-inline-end: 0.6rem;
}

.your-search-card .changes-note :deep(.p-message-text) {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
}

.your-search-card .summary-rows {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.6rem 1.2rem;
    margin: 0;
    font-size: 1.3rem;
}

.your-search-card .summary-rows .summary-row {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
}

/* Set in full, as the page styles every dt as a bold heading */
.your-search-card .summary-rows .summary-row-label {
    margin: 0;
    color: var(--p-text-muted-color);
    font-weight: 400;
    text-align: start;
}

.your-search-card .summary-rows .summary-row-value {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem 0.6rem;
    margin: 0;
    min-inline-size: 0;
    color: var(--p-text-color);
    font-weight: 500;
    overflow-wrap: anywhere;
}

.your-search-card
    .summary-rows
    .summary-row-inactive
    .summary-row-value
    > span:first-child {
    color: var(--p-text-muted-color);
    text-decoration: line-through;
}

.your-search-card .summary-rows .summary-row-note {
    flex-basis: 100%;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 400;
}

.your-search-card .summary-rows .summary-row-changed {
    padding: 0.1rem 0.5rem;
    font-size: 1.1rem;
}

.your-search-card .toggle-rows.p-button {
    align-self: flex-start;
    padding: 0.3rem 0.8rem;
    border-radius: 0.2rem;
    background: var(--arches-search-primary-muted-bg);
    color: var(--p-primary-color);
    font-size: 1.3rem;
    font-weight: 600;
}

.your-search-card .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem;
    padding-block-start: 1.2rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
}

.your-search-card .actions .action.p-button {
    padding: 0.6rem 1.4rem;
    border-radius: 0.2rem;
    font-size: 1.3rem;
    font-weight: 600;
}

/* Same hover as the type chips and the Search Home tabs: primary border and
   text on the usual background. Only the border's colour changes, so the
   button keeps its size. */
.your-search-card .actions .search-library.p-button:not(:disabled):hover {
    border-color: var(--p-primary-color);
    background: var(--p-content-background);
    color: var(--p-primary-color);
}

/* Clear filters sits apart from the two that keep the search */
.your-search-card .actions .clear-filters.p-button {
    margin-inline-start: auto;
}
</style>
