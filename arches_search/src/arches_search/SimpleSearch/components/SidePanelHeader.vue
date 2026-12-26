<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

const CLOSE_EVENT = "close" as const;

const { title, icon } = defineProps<{
    title: string;
    icon: string;
}>();

const emit = defineEmits<{
    (event: typeof CLOSE_EVENT): void;
}>();

const { $gettext } = useGettext();
</script>

<template>
    <div class="side-panel-header">
        <span class="side-panel-header-title">
            <i :class="icon" />
            <span class="side-panel-header-title-text">{{ title }}</span>
        </span>
        <span class="side-panel-header-actions">
            <slot name="actions" />
            <Button
                icon="pi pi-times"
                icon-pos="left"
                class="side-panel-header-close-btn"
                :label="$gettext('Close')"
                :text="true"
                @click="emit(CLOSE_EVENT)"
            />
        </span>
    </div>
</template>

<style scoped>
.side-panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.2rem;
    flex-shrink: 0;
    padding: 0.5rem 1rem;
    min-height: 4.5rem;
    font-size: var(--p-arches-search-font-size);
    font-weight: 600;
    color: var(--p-text-color);
    background: var(--arches-search-page-bg);
    border-block-end: 0.1rem solid var(--p-content-border-color);
}

/* A resource's name can be long: it shortens rather than pushing the
   actions out of the header. */
.side-panel-header .side-panel-header-title {
    display: flex;
    align-items: center;
    min-inline-size: 0;
}

.side-panel-header .side-panel-header-title-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.side-panel-header .side-panel-header-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-shrink: 0;
}

.side-panel-header .side-panel-header-title .pi {
    margin-inline-end: 0.6rem;
    font-size: 1.2rem;
    color: var(--p-primary-color);
}

/* A bordered button on the card background, so Close reads as a control
   against the header's page background in both themes. RelationshipGraph's
   Close button copies these rules. */
.side-panel-header .side-panel-header-close-btn {
    padding: 0.6rem 1.2rem;
    font-size: 1.2rem;
    font-weight: 500;
    /* Set, not inherited, so the button is the same height in every panel */
    line-height: 1.45;
    /* Not --p-text-muted-color: on the header background that is 4.44:1, under
       WCAG AA's 4.5:1 for text this size. */
    color: var(--arches-search-sec-btn-text);
    background: var(--arches-search-card-bg);
    /* At least 3:1 against the header in both themes (WCAG 1.4.11) */
    border: 0.1rem solid var(--arches-search-icon-btn-border);
    border-radius: 0.2rem;
}

/* The full border, not just its color: PrimeVue's hover sets a 1px border,
   which would otherwise replace this one and shift the button. */
.side-panel-header .side-panel-header-close-btn:not(:disabled):hover {
    background: var(--arches-search-sec-btn-hover-bg);
    border: 0.1rem solid var(--p-primary-color);
    color: var(--p-text-color);
}
</style>
