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

.side-panel-header .side-panel-header-close-btn {
    padding: 0.6rem 1.2rem;
    font-size: 1.2rem;
    font-weight: 500;
    /* Not --p-text-muted-color: on the header background that is 4.44:1, under
       WCAG AA's 4.5:1 for text this size. */
    color: var(--arches-search-sec-btn-text);
    border-radius: 0.4rem;
}

/* The secondary button hover color, which stands out against the header's
   page background in both themes. */
.side-panel-header .side-panel-header-close-btn:not(:disabled):hover {
    background: var(--arches-search-sec-btn-hover-bg);
    color: var(--p-text-color);
}
</style>
