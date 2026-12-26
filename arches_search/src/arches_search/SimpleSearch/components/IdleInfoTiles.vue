<script setup lang="ts">
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

const { $gettext } = useGettext();

defineProps<{
    hideFilters?: boolean;
    hideTime?: boolean;
}>();

defineEmits<{
    (event: "open-filters"): void;
    (event: "open-map"): void;
    (event: "open-time"): void;
    (event: "open-saved-searches"): void;
    (event: "open-export-results"): void;
}>();
</script>

<template>
    <div class="idle-info-tiles">
        <div class="idle-info-tiles-header">
            {{ $gettext("Explore your results") }}
        </div>
        <div class="idle-info-tile-grid">
            <Button
                v-if="!hideFilters"
                :text="true"
                class="idle-info-tile"
                @click="$emit('open-filters')"
            >
                <i class="pi pi-filter idle-info-tile-icon" />
                <span class="idle-info-tile-title">
                    {{ $gettext("Filters") }}
                </span>
                <span class="idle-info-tile-desc">
                    {{
                        $gettext(
                            "Filter results by model-specific attributes and controlled values.",
                        )
                    }}
                </span>
            </Button>
            <Button
                :text="true"
                class="idle-info-tile"
                @click="$emit('open-map')"
            >
                <i class="pi pi-map idle-info-tile-icon" />
                <span class="idle-info-tile-title">
                    {{ $gettext("Map View") }}
                </span>
                <span class="idle-info-tile-desc">
                    {{
                        $gettext(
                            "Plot results on an interactive map to explore spatial patterns.",
                        )
                    }}
                </span>
            </Button>
            <Button
                v-if="!hideTime"
                :text="true"
                class="idle-info-tile"
                @click="$emit('open-time')"
            >
                <i class="pi pi-clock idle-info-tile-icon" />
                <span class="idle-info-tile-title">
                    {{ $gettext("Time Filters") }}
                </span>
                <span class="idle-info-tile-desc">
                    {{
                        $gettext(
                            "Narrow results to a date range using the timeline panel.",
                        )
                    }}
                </span>
            </Button>
            <Button
                :text="true"
                class="idle-info-tile"
                @click="$emit('open-saved-searches')"
            >
                <i class="pi pi-bookmark idle-info-tile-icon" />
                <span class="idle-info-tile-title">
                    {{ $gettext("Save Search") }}
                </span>
                <span class="idle-info-tile-desc">
                    {{ $gettext("Save this search to run again later.") }}
                </span>
            </Button>
            <Button
                :text="true"
                class="idle-info-tile"
                @click="$emit('open-export-results')"
            >
                <i class="pi pi-download idle-info-tile-icon" />
                <span class="idle-info-tile-title">
                    {{ $gettext("Export Results") }}
                </span>
                <span class="idle-info-tile-desc">
                    {{
                        $gettext("Export the current results to an Excel file.")
                    }}
                </span>
            </Button>
        </div>
    </div>
</template>

<style scoped>
.idle-info-tiles {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow-y: auto;
    background: var(--arches-search-card-bg);
}

.idle-info-tiles-header {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    padding: 0.5rem 1rem;
    min-height: 4.5rem;
    font-size: 1.2rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06rem;
    color: var(--p-text-muted-color);
    background: var(--arches-search-page-bg);
    border-block-end: 0.15rem solid var(--p-content-border-color);
}

.idle-info-tile-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1.2rem;
    padding: 1.6rem;
}

.idle-info-tile {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 1.4rem 1.2rem;
    text-align: start;
    color: inherit;
    background: var(--arches-search-card-bg);
    border: 0.15rem solid var(--p-content-border-color);
    border-radius: 0.8rem;
    transition:
        border-color 0.12s,
        background 0.12s,
        color 0.12s;
}

/* Matches the resource type buttons. The full border, not just its color:
   PrimeVue's own hover rule sets a 1px border that would otherwise replace
   this tile's width and shift the grid. */
.idle-info-tile:not(:disabled):hover {
    border: 0.15rem solid var(--p-primary-color);
    background: var(--p-content-background);
    color: var(--p-primary-color);
}

.idle-info-tile:not(:disabled):hover .idle-info-tile-title {
    color: var(--p-primary-color);
}

.idle-info-tile-icon {
    font-size: 2rem;
    color: var(--p-primary-color);
}

.idle-info-tile-title {
    font-size: 1.3rem;
    font-weight: 600;
    color: var(--p-text-color);
}

.idle-info-tile-desc {
    font-size: 1.2rem;
    color: var(--p-text-muted-color);
    line-height: 1.4;
}
</style>
