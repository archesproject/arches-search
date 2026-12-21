<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import { routeNames } from "@/arches_search/routes.ts";

const router = useRouter();
const route = useRoute();
const { $gettext } = useGettext();

const isSimpleSearch = computed(() => route.name === routeNames.simpleSearch);
</script>

<template>
    <nav class="search-nav-links">
        <Button
            icon="pi pi-home"
            icon-pos="left"
            class="search-nav-link"
            :label="$gettext('Search Home')"
            :text="true"
            @click="router.push({ name: routeNames.searchLanding })"
        />
        <Button
            v-if="isSimpleSearch"
            icon="pi pi-sliders-h"
            icon-pos="left"
            class="search-nav-link"
            :label="$gettext('Advanced Search')"
            :text="true"
            @click="router.push({ name: routeNames.advancedSearch })"
        />
        <Button
            v-else
            icon="pi pi-arrow-left"
            icon-pos="left"
            class="search-nav-link"
            :label="$gettext('Simple Search')"
            :text="true"
            @click="router.push({ name: routeNames.simpleSearch })"
        />
    </nav>
</template>

<style scoped>
.search-nav-links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem;
}

.search-nav-link {
    padding: 0.5rem 1.2rem;
    color: var(--p-highlight-color);
    border-radius: var(--arches-search-radius-pill);
    background: var(--p-highlight-background);
    font-size: 1.2rem;
    font-weight: 600;
    white-space: nowrap;
    transition:
        background 0.15s,
        color 0.15s;
}

.search-nav-link:hover {
    background: var(--p-highlight-focus-background);
    color: var(--p-highlight-focus-color);
}
</style>
