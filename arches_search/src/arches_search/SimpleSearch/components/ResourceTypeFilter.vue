<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import { useSearchFilters } from "@/arches_search/SimpleSearch/composables/useSearchFilters.ts";

import type { ResourceType } from "@/arches_search/SimpleSearch/types.ts";

const RESOURCE_TYPE_FALLBACK_KEY = "__all__";

const { $gettext, current } = useGettext();
const {
    toggleGraph,
    activeGraphs,
    availableGraphs,
    loadAvailableGraphs,
    resourceTypeCounts,
    searchResults,
} = useSearchFilters();

const hasResourceTypeLoadError = ref(false);

const compactCountFormatter = computed(
    () => new Intl.NumberFormat(current, { notation: "compact" }),
);
const fullCountFormatter = computed(() => new Intl.NumberFormat(current));

const resourceTypeLoadErrorMessage = computed(() =>
    $gettext("Resource type filters are unavailable."),
);

const allResourceType = computed<ResourceType>(() => ({
    id: null,
    slug: "",
    label: $gettext("All"),
    icon: "",
}));

const displayedResourceTypes = computed<ResourceType[]>(() => [
    allResourceType.value,
    ...availableGraphs.value,
]);

const resourceTypeCountsByGraphId = computed<Map<string, number>>(() => {
    const countsByGraphId = new Map<string, number>();
    for (const resourceTypeCount of resourceTypeCounts.value) {
        countsByGraphId.set(
            resourceTypeCount.graph_id,
            resourceTypeCount.count,
        );
    }
    return countsByGraphId;
});

watchEffect(async () => {
    await loadResourceTypes();
});

async function loadResourceTypes(): Promise<void> {
    try {
        hasResourceTypeLoadError.value = false;
        await loadAvailableGraphs();
    } catch (error) {
        console.error(error);
        hasResourceTypeLoadError.value = true;
    }
}

function getResourceTypeButtonKey(resourceType: ResourceType): string {
    return resourceType.id ?? RESOURCE_TYPE_FALLBACK_KEY;
}

function isResourceTypeSelected(resourceType: ResourceType): boolean {
    if (resourceType.id === null) {
        return activeGraphs.value.length === 0;
    }

    return activeGraphs.value.some((graph) => graph.id === resourceType.id);
}

function selectGraph(resourceType: ResourceType): void {
    toggleGraph(resourceType);
}

function getResourceTypeCount(resourceType: ResourceType): number | null {
    // Every resource type keeps its count while others are selected; "All"
    // shows the search's own total while selected, and the sum otherwise.
    if (resourceType.id === null) {
        if (isResourceTypeSelected(resourceType)) {
            return searchResults.value.pagination.total_results;
        }
        if (resourceTypeCountsByGraphId.value.size === 0) {
            return null;
        }
        let totalCount = 0;
        for (const count of resourceTypeCountsByGraphId.value.values()) {
            totalCount += count;
        }
        return totalCount;
    }

    return resourceTypeCountsByGraphId.value.get(resourceType.id) ?? null;
}

function hasResourceTypeCount(resourceType: ResourceType): boolean {
    return getResourceTypeCount(resourceType) !== null;
}

function getResourceTypeCountDisplay(resourceType: ResourceType): string {
    return $gettext("(%{count})", {
        count: compactCountFormatter.value.format(
            getResourceTypeCount(resourceType) ?? 0,
        ),
    });
}

function getResourceTypeTooltip(resourceType: ResourceType): string {
    const count = getResourceTypeCount(resourceType);
    if (count === null) {
        return resourceType.label;
    }

    return $gettext("%{label} — %{count} records", {
        label: resourceType.label,
        count: fullCountFormatter.value.format(count),
    });
}
</script>

<template>
    <div class="resource-type-filter">
        <Button
            v-for="resourceType in displayedResourceTypes"
            :key="getResourceTypeButtonKey(resourceType)"
            class="type-btn"
            severity="secondary"
            size="large"
            type="button"
            variant="outlined"
            :class="{ active: isResourceTypeSelected(resourceType) }"
            :title="getResourceTypeTooltip(resourceType)"
            @click="selectGraph(resourceType)"
        >
            <i
                v-if="resourceType.icon"
                class="type-icon"
                :class="resourceType.icon"
            />
            <span class="type-label">{{ resourceType.label }}</span>
            <span
                v-if="hasResourceTypeCount(resourceType)"
                class="type-count"
            >
                {{ getResourceTypeCountDisplay(resourceType) }}
            </span>
        </Button>

        <span
            v-if="hasResourceTypeLoadError"
            aria-live="polite"
            class="load-error"
            role="status"
        >
            {{ resourceTypeLoadErrorMessage }}
        </span>
    </div>
</template>

<style scoped>
/* Wraps onto more rows rather than scrolling, so no type is hidden past the
   edge of a narrow window */
.resource-type-filter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    padding: 0.2rem 1.6rem 1.4rem;
}

.resource-type-filter .type-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    gap: 0.5rem;
    padding: 0.7rem 1.2rem;
    block-size: 2.7rem;
    border: 0.15rem solid var(--arches-search-chip-border);
    border-radius: var(--arches-search-radius-pill);
    background: var(--p-content-background);
    color: var(--arches-search-sec-btn-text);
    font-size: 1.2rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    user-select: none;
    transition:
        background 0.12s,
        border-color 0.12s,
        color 0.12s;
}

/* The full border, not just its color: PrimeVue's own hover rule sets a 1px
   border that would otherwise replace this button's width and shift the row. */
.resource-type-filter .type-btn:not(:disabled):hover {
    border: 0.15rem solid var(--p-primary-color);
    background: var(--p-content-background);
    color: var(--p-primary-color);
}

.resource-type-filter .type-btn.active {
    background: var(--p-primary-color);
    border-color: var(--p-primary-color);
    color: var(--p-primary-contrast-color);
}

.resource-type-filter .type-btn.active:not(:disabled):hover {
    background: var(--p-primary-color);
    border: 0.15rem solid var(--p-primary-color);
    color: var(--p-primary-contrast-color);
}

.resource-type-filter .type-btn .type-icon {
    font-size: 1.1rem;
}

.resource-type-filter .type-btn .type-count {
    margin-inline-start: 0.1rem;
    font-size: 1rem;
    font-weight: 500;
}

.resource-type-filter .load-error {
    color: var(--p-surface-500);
    font-size: var(--p-arches-search-font-size);
}
</style>
