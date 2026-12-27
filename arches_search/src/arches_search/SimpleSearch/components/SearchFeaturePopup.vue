<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import FeaturePopup from "@/arches_vue_components/components/MapComponent/components/FeaturePopup.vue";

import { useSearchHere } from "@/arches_search/SimpleSearch/composables/useSearchHere.ts";

import type { Feature, Geometry } from "geojson";

const { features } = defineProps<{
    features: Feature[];
}>();

const index = defineModel<number>("index", { default: 0 });

const searchHere = useSearchHere();
const { $gettext } = useGettext();

function onSearchHere(geometry: Geometry, close: () => void): void {
    searchHere?.(geometry);
    close();
}
</script>

<template>
    <FeaturePopup
        v-model:index="index"
        :features="features"
    >
        <template #footer-actions="{ geometry, close }">
            <Button
                v-if="searchHere && geometry"
                class="search-feature-popup-search-here"
                icon="pi pi-search"
                size="small"
                :label="$gettext('Search here')"
                :link="true"
                @click="onSearchHere(geometry, close)"
            />
        </template>
    </FeaturePopup>
</template>

<style scoped>
/* Matches the popup's Report link beside it */
.search-feature-popup-search-here {
    padding-inline: 0.25rem;
    font-size: 1.25rem;
    font-weight: 600;
}
</style>
