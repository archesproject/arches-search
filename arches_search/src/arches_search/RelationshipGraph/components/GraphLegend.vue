<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import {
    MAX_SIZE_RELATED_COUNT,
    nodeSize,
} from "@/arches_search/RelationshipGraph/utils/graph-elements.ts";

interface SizeSample {
    relatedCount: number;
    label: string;
    diameter: string;
}

// The samples are drawn at a fixed fraction of a node's size on the canvas,
// in rem, so their sizes compare as the nodes' do
const SAMPLE_SCALE_REM = 0.06;
const MIDDLE_SAMPLE_RELATED_COUNT = 10;

const { $gettext } = useGettext();

const samples = computed<SizeSample[]>(() =>
    [0, MIDDLE_SAMPLE_RELATED_COUNT, MAX_SIZE_RELATED_COUNT].map(
        (relatedCount) => ({
            relatedCount,
            label:
                relatedCount === MAX_SIZE_RELATED_COUNT
                    ? $gettext("%{count}+", { count: String(relatedCount) })
                    : String(relatedCount),
            diameter: `${nodeSize(relatedCount) * SAMPLE_SCALE_REM}rem`,
        }),
    ),
);
</script>

<template>
    <section
        class="graph-legend"
        :aria-label="$gettext('Graph legend')"
    >
        <h5 class="title">{{ $gettext("Node size") }}</h5>
        <ul class="samples">
            <li
                v-for="sample in samples"
                :key="sample.relatedCount"
                class="sample"
            >
                <span
                    class="circle"
                    aria-hidden="true"
                    :style="{
                        inlineSize: sample.diameter,
                        blockSize: sample.diameter,
                    }"
                />
                <span class="count">{{ sample.label }}</span>
            </li>
        </ul>
        <p class="caption">
            {{
                $gettext(
                    "Relationships each resource has in all, including ones not drawn",
                )
            }}
        </p>
    </section>
</template>

<style scoped>
.graph-legend {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    max-inline-size: 20rem;
    padding: 0.8rem 1rem;
    border: 0.0625rem solid var(--p-content-border-color);
    border-radius: 0.2rem;
    background: var(--arches-search-card-bg);
    box-shadow: var(--arches-search-card-shadow);
}

.graph-legend .title {
    margin: 0;
    font-size: 1.2rem;
    font-weight: 600;
    color: var(--p-text-color);
}

.graph-legend .samples {
    display: flex;
    align-items: flex-end;
    gap: 1.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.graph-legend .samples .sample {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
}

.graph-legend .samples .sample .circle {
    border-radius: 50%;
    border: 0.0625rem solid var(--p-text-muted-color);
    /* A tint of the muted text, so it suits the light and dark themes alike */
    background: color-mix(in srgb, var(--p-text-muted-color) 25%, transparent);
}

.graph-legend .samples .sample .count {
    font-size: 1.1rem;
    color: var(--p-text-muted-color);
}

.graph-legend .caption {
    margin: 0;
    font-size: 1.1rem;
    color: var(--p-text-muted-color);
}
</style>
