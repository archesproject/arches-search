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

/* Pill links: they fill with the primary color on hover, with a soft ring,
   and the back arrow nudges in the direction it points. The selectors include
   .p-button so they beat OpenVue's own text-button hover rule. */
.search-nav-links .search-nav-link.p-button {
    padding: 0.5rem 1.2rem;
    border-radius: var(--arches-search-radius-pill);
    background: var(--p-highlight-background);
    color: var(--p-highlight-color);
    font-size: 1.2rem;
    font-weight: 600;
    white-space: nowrap;
    transition:
        background-color 0.15s,
        color 0.15s,
        box-shadow 0.15s,
        transform 0.15s;
}

.search-nav-links .search-nav-link.p-button:not(:disabled):hover {
    background: var(--p-primary-color);
    color: var(--p-primary-contrast-color);
    box-shadow: var(--arches-search-chip-hover-shadow);
}

.search-nav-links .search-nav-link.p-button:not(:disabled):active {
    transform: scale(0.97);
}

.search-nav-links .search-nav-link.p-button:focus-visible {
    outline: 0.2rem solid var(--p-primary-color);
    outline-offset: 0.2rem;
}

.search-nav-links .search-nav-link :deep(.p-button-icon) {
    transition: transform 0.15s;
}

.search-nav-links .search-nav-link:hover :deep(.pi-arrow-left) {
    transform: translateX(-0.2rem);
}

@media (prefers-reduced-motion: reduce) {
    .search-nav-links .search-nav-link.p-button,
    .search-nav-links .search-nav-link :deep(.p-button-icon) {
        transition: none;
    }

    .search-nav-links .search-nav-link.p-button:not(:disabled):active,
    .search-nav-links .search-nav-link:hover :deep(.pi-arrow-left) {
        transform: none;
    }
}
</style>
