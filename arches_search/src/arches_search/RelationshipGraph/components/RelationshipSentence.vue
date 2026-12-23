<script setup lang="ts">
import { useGettext } from "vue3-gettext";

// `stacked` puts each part on a line of its own, for narrow places
const { stacked = false } = defineProps<{
    fromName: string;
    toName: string;
    label: string;
    stacked?: boolean;
}>();

const { $gettext } = useGettext();
</script>

<template>
    <span
        class="relationship-sentence"
        :class="{ 'relationship-sentence-stacked': stacked }"
    >
        <span class="resource">{{ fromName }}</span>
        {{ " " }}
        <span class="relationship-type">
            {{ label || $gettext("Unspecified relationship") }}
        </span>
        {{ " " }}
        <span class="resource">{{ toName }}</span>
    </span>
</template>

<style scoped>
.relationship-sentence {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.6rem;
}

.relationship-sentence.relationship-sentence-stacked {
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: flex-start;
    gap: 0.4rem;
}

.relationship-sentence .resource {
    font-weight: 500;
    overflow-wrap: anywhere;
}

.relationship-sentence .relationship-type {
    padding: 0.1rem 0.8rem;
    border-radius: var(--arches-search-radius-pill);
    background: var(--arches-search-chip-search-bg);
    color: var(--arches-search-chip-search-text);
    font-size: 1.2rem;
}
</style>
