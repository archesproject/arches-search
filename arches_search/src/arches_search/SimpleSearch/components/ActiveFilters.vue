<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import type { ActiveFilter } from "@/arches_search/SimpleSearch/types.ts";

const CLEAR_ALL_EVENT = "clear-all" as const;
const EXCLUDE_ICON = "pi pi-ban";
const INCLUDE_ICON = "pi pi-check-circle";

const { activeFilters } = defineProps<{
    activeFilters: ActiveFilter[];
}>();

const emit = defineEmits<{
    (event: typeof CLEAR_ALL_EVENT): void;
}>();

const { $gettext } = useGettext();

const hasActiveFilters = computed(() => activeFilters.length > 0);

function editTitle(activeFilter: ActiveFilter): string | undefined {
    if (activeFilter.inactiveNote) {
        return activeFilter.inactiveNote;
    }
    if (!activeFilter.onEdit) {
        return undefined;
    }

    return $gettext("Click to edit %{category} filter", {
        category: activeFilter.category,
    });
}

function removeLabel(activeFilter: ActiveFilter): string {
    return $gettext("Remove %{category} filter", {
        category: activeFilter.category,
    });
}

function toggleExclusionLabel(activeFilter: ActiveFilter): string {
    if (activeFilter.inverted) {
        return $gettext("Include %{category} filter", {
            category: activeFilter.category,
        });
    }
    return $gettext("Exclude %{category} filter", {
        category: activeFilter.category,
    });
}

function toggleExclusionIcon(activeFilter: ActiveFilter): string {
    if (activeFilter.inverted) {
        return INCLUDE_ICON;
    }
    return EXCLUDE_ICON;
}

function onChipClick(activeFilter: ActiveFilter): void {
    activeFilter.onEdit?.();
}

function clearFilter(activeFilter: ActiveFilter): void {
    activeFilter.clear();
}

function clearAllFilters(): void {
    for (const activeFilter of activeFilters) {
        clearFilter(activeFilter);
    }

    emit(CLEAR_ALL_EVENT);
}
</script>

<template>
    <div
        v-if="hasActiveFilters"
        class="active-filters"
    >
        <span class="filter-tag-label">{{ $gettext("Filters:") }}</span>

        <div
            v-for="activeFilter in activeFilters"
            :key="activeFilter.id"
            class="filter-chip"
            :class="[
                'filter-chip-' + activeFilter.kind,
                { 'filter-chip-editable': activeFilter.onEdit != null },
                { 'filter-chip-inactive': activeFilter.inactiveNote },
            ]"
        >
            <Button
                class="fc-body"
                :text="true"
                :title="editTitle(activeFilter)"
                @click="onChipClick(activeFilter)"
            >
                <i :class="[activeFilter.icon, 'fc-icon']" />
                <span class="fc-category">{{ activeFilter.category }}</span>
                <span class="fc-sep">·</span>
                <span
                    v-if="activeFilter.inverted"
                    class="fc-not"
                >
                    {{ $gettext("not") }}
                </span>
                <span class="fc-value">{{ activeFilter.text }}</span>
                <span
                    v-if="activeFilter.inactiveNote"
                    class="fc-inactive"
                >
                    {{ $gettext("not applied") }}
                </span>
            </Button>
            <Button
                v-if="activeFilter.toggleInverted"
                class="fc-toggle-exclusion"
                :text="true"
                :title="toggleExclusionLabel(activeFilter)"
                :aria-label="toggleExclusionLabel(activeFilter)"
                @click="activeFilter.toggleInverted()"
            >
                <i :class="toggleExclusionIcon(activeFilter)" />
            </Button>
            <Button
                class="fc-dismiss"
                :text="true"
                :aria-label="removeLabel(activeFilter)"
                @click="clearFilter(activeFilter)"
            >
                <i class="pi pi-times" />
            </Button>
        </div>

        <Button
            class="clear-all-button"
            type="button"
            variant="text"
            :label="$gettext('Clear all')"
            @click="clearAllFilters"
        />
    </div>
</template>

<style scoped>
.active-filters {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.6rem;
    padding-block: 0.8rem;
    padding-inline: 2.4rem;
    border-block-start: 0.1rem solid var(--p-content-border-color);
    min-block-size: 4.4rem;
}

.filter-tag-label {
    font-size: 1.1rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.055rem;
    color: var(--p-text-muted-color);
    white-space: nowrap;
}

.filter-chip {
    display: inline-flex;
    align-items: center;
    border-radius: var(--arches-search-radius-pill);
    font-size: 1.2rem;
    font-weight: 500;
    border: 0.15rem solid transparent;
    user-select: none;
    background: transparent;
    overflow: hidden;
    transition: box-shadow 0.12s;
}

.filter-chip-editable:hover {
    box-shadow: var(--arches-search-chip-hover-shadow);
}

.fc-body,
.fc-toggle-exclusion,
.fc-dismiss {
    border-radius: 0;
    color: inherit;
}

.fc-body:focus-visible,
.fc-toggle-exclusion:focus-visible,
.fc-dismiss:focus-visible {
    outline: 0.2rem solid var(--p-primary-color);
    outline-offset: -0.2rem;
}

.fc-body {
    gap: 0.5rem;
    padding-block: 0.4rem;
    padding-inline: 1rem 0.8rem;
    font-size: 1.2rem;
    font-weight: 500;
    line-height: 1;
    cursor: default;
}

.filter-chip-editable .fc-body {
    cursor: pointer;
}

.fc-icon {
    font-size: 1rem;
    flex-shrink: 0;
}

.fc-category {
    font-size: 1rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04rem;
    opacity: 0.7;
}

.fc-sep {
    opacity: 0.4;
    margin-inline: 0.1rem;
}

.fc-value {
    font-weight: 600;
}

.fc-not {
    font-weight: 700;
    text-transform: uppercase;
}

.fc-toggle-exclusion,
.fc-dismiss {
    padding-block: 0.4rem;
    padding-inline: 0.4rem 0.8rem;
    font-size: 1rem;
    opacity: 0.6;
    transition: opacity 0.12s;
}

.fc-toggle-exclusion:hover,
.fc-dismiss:hover {
    opacity: 1;
}

/* A deeper shade of the chip's own color, replacing the theme's blue text
   button hover, which clashes with every chip but the search term's. Each
   chip sets its text color, so currentColor tints it in its own hue. */
.filter-chip .fc-body:not(:disabled):hover,
.filter-chip .fc-toggle-exclusion:not(:disabled):hover,
.filter-chip .fc-dismiss:not(:disabled):hover {
    background: color-mix(in srgb, currentColor 12%, transparent);
    color: inherit;
}

.filter-chip-term {
    background: var(--arches-search-chip-search-bg);
    border-color: var(--arches-search-chip-search-border);
    color: var(--arches-search-chip-search-text);
}

.filter-chip-resource-type {
    background: var(--arches-search-filter-resource-type-bg);
    border-color: var(--arches-search-filter-resource-type-border);
    color: var(--arches-search-filter-resource-type-text);
}

.filter-chip-time {
    background: var(--arches-search-filter-time-bg);
    border-color: var(--arches-search-filter-time-border);
    color: var(--arches-search-filter-time-text);
}

.filter-chip-map {
    background: var(--arches-search-filter-map-bg);
    border-color: var(--arches-search-filter-map-border);
    color: var(--arches-search-filter-map-text);
}

.filter-chip-attribute {
    background: var(--arches-search-filter-attribute-bg);
    border-color: var(--arches-search-filter-attribute-border);
    color: var(--arches-search-filter-attribute-text);
}

.filter-chip-controlled-term {
    background: var(--arches-search-filter-controlled-term-bg);
    border-color: var(--arches-search-filter-controlled-term-border);
    color: var(--arches-search-filter-controlled-term-text);
}

.filter-chip-record {
    background: var(--arches-search-filter-record-bg);
    border-color: var(--arches-search-filter-record-border);
    color: var(--arches-search-filter-record-text);
}

.filter-chip.filter-chip-inactive {
    opacity: 0.55;
}

.filter-chip-inactive .fc-inactive {
    font-style: italic;
}

.clear-all-button {
    padding: 0;
    margin-inline-start: 0.6rem;
    font-size: 1.1rem;
    color: var(--p-primary-color);
    text-decoration: underline;
}
</style>
