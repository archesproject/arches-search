<script setup lang="ts">
import { ref } from "vue";
import { useGettext } from "vue3-gettext";

import ResourceTypeGrid from "@/arches_search/components/ResourceTypeGrid/ResourceTypeGrid.vue";
import SavedSearchesTab from "@/arches_search/SearchLanding/components/SavedSearchesTab.vue";
import SearchLandingTabs from "@/arches_search/SearchLanding/components/SearchLandingTabs.vue";

import type { GraphModel } from "@/arches_search/AdvancedSearch/types.ts";
import type { SelectResourceTypeEvent } from "@/arches_search/components/ResourceTypeGrid/ResourceTypeGrid.vue";
import type { RunSearchEvent } from "@/arches_search/SearchLanding/components/SavedSearchesTab.vue";
import type { LandingTab } from "@/arches_search/SearchLanding/types.ts";

const SELECT_RESOURCE_TYPE_EVENT = "select-resource-type" as const;
const RUN_SAVED_SEARCH_EVENT = "run-saved-search" as const;
const RESOURCE_TYPES_TAB = "resource-types" as const;
const SAVED_SEARCHES_TAB = "saved-searches" as const;

const { resourceTypes } = defineProps<{
    resourceTypes: GraphModel[];
}>();

const emit = defineEmits<{
    (
        event: typeof SELECT_RESOURCE_TYPE_EVENT,
        payload: SelectResourceTypeEvent,
    ): void;
    (event: typeof RUN_SAVED_SEARCH_EVENT, payload: RunSearchEvent): void;
}>();

const { $gettext } = useGettext();

const tabs: LandingTab[] = [
    {
        slug: RESOURCE_TYPES_TAB,
        label: $gettext("Resource Types"),
        icon: "pi pi-sitemap",
        component: "arches_search/components/ResourceTypeGrid/ResourceTypeGrid",
    },
    {
        slug: SAVED_SEARCHES_TAB,
        label: $gettext("Saved Searches"),
        icon: "pi pi-bookmark",
        component: "arches_search/SearchLanding/components/SavedSearchesTab",
    },
];

const activeTab = ref<string>(RESOURCE_TYPES_TAB);
</script>

<template>
    <div class="resource-type-chooser">
        <div class="intro">
            <h2 class="title">
                {{ $gettext("What would you like to search for?") }}
            </h2>
            <p class="subtitle">
                {{
                    $gettext(
                        "Every advanced search finds one type of resource. Choose it to start building your query, or run an advanced search you have saved.",
                    )
                }}
            </p>
        </div>

        <SearchLandingTabs
            v-model="activeTab"
            :tabs="tabs"
        />

        <ResourceTypeGrid
            v-if="activeTab === RESOURCE_TYPES_TAB"
            :resource-types="resourceTypes"
            :is-loading="false"
            @select-resource-type="emit(SELECT_RESOURCE_TYPE_EVENT, $event)"
        />
        <SavedSearchesTab
            v-else
            :only-advanced-queries="true"
            :navigates-on-run="false"
            @run-search="emit(RUN_SAVED_SEARCH_EVENT, $event)"
        />
    </div>
</template>

<style scoped>
.resource-type-chooser {
    display: flex;
    flex-direction: column;
    gap: 2rem;
    block-size: 100%;
    padding: 3.2rem;
    overflow-y: auto;
    background: var(--arches-search-page-bg);
}

.resource-type-chooser .intro {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    max-inline-size: 72rem;
}

.resource-type-chooser .intro .title {
    margin: 0;
    color: var(--p-text-color);
    font-size: 2.2rem;
    font-weight: 700;
}

.resource-type-chooser .intro .subtitle {
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.4rem;
    line-height: 1.5;
}
</style>
