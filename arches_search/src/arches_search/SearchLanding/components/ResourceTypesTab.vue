<script setup lang="ts">
import { ref, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";
import { useRouter } from "vue-router";

import ResourceTypeGrid from "@/arches_search/components/ResourceTypeGrid/ResourceTypeGrid.vue";

import { getGraphs } from "@/arches_search/AdvancedSearch/api.ts";
import { routeNames } from "@/arches_search/routes.ts";
import { usePendingSearchStore } from "@/arches_search/stores/usePendingSearchStore.ts";

import type { GraphModel } from "@/arches_search/AdvancedSearch/types.ts";
import type { SelectResourceTypeEvent } from "@/arches_search/components/ResourceTypeGrid/ResourceTypeGrid.vue";

const { $gettext } = useGettext();
const router = useRouter();

const resourceTypes = ref<GraphModel[]>([]);
const hasLoadError = ref(false);
const resourceTypesLoading = ref(true);

watchEffect(() => {
    loadResourceTypes();
});

async function loadResourceTypes(): Promise<void> {
    try {
        hasLoadError.value = false;
        resourceTypes.value = await getGraphs();
    } catch (error) {
        console.error(error);
        resourceTypes.value = [];
        hasLoadError.value = true;
    } finally {
        resourceTypesLoading.value = false;
    }
}

function onSelectResourceType({ graphSlug }: SelectResourceTypeEvent): void {
    usePendingSearchStore().set({ graphSlugs: [graphSlug] });
    router.push({ name: routeNames.simpleSearch });
}
</script>

<template>
    <div class="resource-types-tab">
        <ResourceTypeGrid
            :resource-types="resourceTypes"
            :is-loading="resourceTypesLoading"
            @select-resource-type="onSelectResourceType"
        />

        <span
            v-if="hasLoadError"
            aria-live="polite"
            class="load-error"
            role="status"
        >
            {{ $gettext("Resource types are unavailable.") }}
        </span>
    </div>
</template>

<style scoped>
.resource-types-tab .load-error {
    color: var(--p-surface-500);
    font-size: var(--p-arches-search-font-size);
}
</style>
