<script setup lang="ts">
import { computed, useTemplateRef } from "vue";

import type { ResultPanelHost } from "@/arches_search/ResultPanels/composables/useResultPanelHost.ts";

const { host } = defineProps<{
    host: ResultPanelHost;
}>();

const overlayElement = useTemplateRef<HTMLDivElement>("overlay");

// A new panel for each result, so it loads that result afresh
const panelKey = computed<string>(() => {
    const openPanel = host.openPanel.value;
    return `${openPanel?.panelId}:${openPanel?.target?.resourceInstanceId ?? ""}`;
});

function focusPanel(): void {
    overlayElement.value?.focus({ preventScroll: true });
}
</script>

<template>
    <!-- Over the side panel rather than in its place, so what the side panel
         shows (the map, a filter) is still there, as it was, on closing. -->
    <Transition
        name="result-panel-overlay-slide"
        @after-enter="focusPanel"
    >
        <div
            v-if="host.activeDefinition.value"
            ref="overlay"
            class="result-panel-overlay"
            tabindex="-1"
            @keydown.esc.stop="host.dismiss()"
        >
            <component
                :is="host.activeDefinition.value.component"
                :key="panelKey"
                :target="host.openPanel.value?.target ?? null"
                @close="host.dismiss()"
            />
        </div>
    </Transition>
</template>

<style scoped>
.result-panel-overlay {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: flex;
    flex-direction: column;
    background-color: var(--arches-search-card-bg);
    border-inline-start: 0.1rem solid var(--p-content-border-color);
    box-shadow: var(--arches-search-card-shadow-hover);
    outline: none;
}

.result-panel-overlay-slide-enter-active,
.result-panel-overlay-slide-leave-active {
    transition:
        translate 240ms ease,
        opacity 180ms ease;
}

.result-panel-overlay-slide-enter-from,
.result-panel-overlay-slide-leave-to {
    translate: 100% 0;
    opacity: 0;
}

/* All inside :global(): a scoped class after :global(...) is dropped */
:global([dir="rtl"] .result-panel-overlay-slide-enter-from),
:global([dir="rtl"] .result-panel-overlay-slide-leave-to) {
    translate: -100% 0;
}

@media (prefers-reduced-motion: reduce) {
    .result-panel-overlay-slide-enter-active,
    .result-panel-overlay-slide-leave-active {
        transition: opacity 180ms ease;
    }

    .result-panel-overlay-slide-enter-from,
    .result-panel-overlay-slide-leave-to {
        translate: 0 0;
    }
}
</style>
