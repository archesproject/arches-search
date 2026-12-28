<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useGettext } from "vue3-gettext";

import Card from "openvue/card";

import SearchNavLinks from "@/arches_search/components/SearchNavLinks/SearchNavLinks.vue";
import { routeNames } from "@/arches_search/routes.ts";
import { provideSearchFilters } from "@/arches_search/SimpleSearch/composables/useSearchFilters.ts";
import { usePendingSearchStore } from "@/arches_search/stores/usePendingSearchStore.ts";

const router = useRouter();
const route = useRoute();
const { $gettext } = useGettext();

provideSearchFilters();

router.afterEach((to, _from, failure) => {
    if (to.name !== routeNames.simpleSearch || failure) {
        usePendingSearchStore().clear();
    }
});

const isSearchLanding = computed(() => route.name === routeNames.searchLanding);
const isSimpleSearch = computed(() => route.name === routeNames.simpleSearch);
const showHeader = computed(
    () => !isSearchLanding.value && !isSimpleSearch.value,
);
</script>

<template>
    <Card
        :class="{
            'search-card': !isSearchLanding,
            'search-landing-card': isSearchLanding,
        }"
    >
        <template #header>
            <header
                v-if="showHeader"
                class="search-header"
            >
                <h1 class="search-title">
                    <i class="pi pi-sliders-h" />
                    {{ $gettext("Advanced Search") }}
                </h1>
                <SearchNavLinks />
            </header>
        </template>
        <template #content>
            <router-view />
        </template>
    </Card>
</template>

<style>
/* Every toast on the search pages. Toasts are teleported to <body>, and the
   theme sizes their summary and detail on their own. */
body:has(:is(.search-card, .search-landing-card))
    :is(.p-toast-summary, .p-toast-detail) {
    font-size: 1.3rem;
}

/* Every inline message on the search pages, whatever size the theme gives
   its variant */
:is(.search-card, .search-landing-card) .p-message .p-message-text {
    font-size: 1.2rem;
}

/* Wider than the theme's 25rem, so a message reads in a few lines */
body:has(:is(.search-card, .search-landing-card)) .p-toast {
    inline-size: 40rem;
    max-inline-size: calc(100vw - 3.2rem);
}
</style>

<style scoped>
.search-card {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0;
    background-color: var(--arches-search-card-bg);
    box-shadow: var(--arches-search-card-shadow);
}

.search-landing-card {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    overflow-y: auto;
    border-radius: 0;
    background-color: var(--arches-search-page-bg);
}

.search-header {
    display: flex;
    flex-shrink: 0;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1.6rem;
    padding: 1.4rem 2.4rem;
    border-block-end: 0.1rem solid var(--p-content-border-color);
    background-color: var(--arches-search-card-bg);
}

.search-title {
    display: flex;
    align-items: center;
    gap: 1.2rem;
    margin: 0;
    color: var(--p-text-color);
    font-size: 2.2rem;
    font-weight: 700;
    letter-spacing: -0.044rem;
}

.search-title .pi {
    font-size: 1.8rem;
    color: var(--p-primary-color);
}

.search-card :deep(.p-card-body),
.search-landing-card :deep(.p-card-body) {
    display: flex;
    flex-direction: column;
    flex: 1;
    padding: 0;
}

.search-card :deep(.p-card-content),
.search-landing-card :deep(.p-card-content) {
    flex: 1;
}

.search-card :deep(.p-card-body) {
    min-block-size: 0;
    overflow-x: hidden;
    overflow-y: hidden;
}

.search-card :deep(.p-card-content) {
    min-block-size: 0;
}
</style>
