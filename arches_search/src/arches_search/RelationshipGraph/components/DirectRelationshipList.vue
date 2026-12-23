<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";

import RelationshipSentence from "@/arches_search/RelationshipGraph/components/RelationshipSentence.vue";

import type { PathRelationship } from "@/arches_search/RelationshipGraph/types.ts";

// Two resources can share many relationships, so they are shown a page at a time
const PAGE_SIZE = 10;

const { fromTitle, toTitle, relationships } = defineProps<{
    fromTitle: string;
    toTitle: string;
    relationships: PathRelationship[];
}>();

const { $gettext } = useGettext();

const pageIndex = ref(0);

const pageCount = computed<number>(() =>
    Math.ceil(relationships.length / PAGE_SIZE),
);

const pageRelationships = computed<PathRelationship[]>(() =>
    relationships.slice(
        pageIndex.value * PAGE_SIZE,
        (pageIndex.value + 1) * PAGE_SIZE,
    ),
);

const isPaged = computed<boolean>(() => relationships.length > PAGE_SIZE);

const rangeLabel = computed<string>(() =>
    $gettext("%{first}–%{last} of %{total}", {
        first: String(pageIndex.value * PAGE_SIZE + 1),
        last: String(
            Math.min((pageIndex.value + 1) * PAGE_SIZE, relationships.length),
        ),
        total: String(relationships.length),
    }),
);

// A different pair, or a reload, starts again at the first page
watch(
    () => relationships,
    () => {
        pageIndex.value = 0;
    },
);

function goToPage(index: number): void {
    pageIndex.value = Math.min(Math.max(index, 0), pageCount.value - 1);
}
</script>

<template>
    <div class="direct-relationship-list">
        <ul class="relationships">
            <li
                v-for="relationship in pageRelationships"
                :key="relationship.id"
                class="relationship"
            >
                <RelationshipSentence
                    :from-name="relationship.is_reversed ? toTitle : fromTitle"
                    :to-name="relationship.is_reversed ? fromTitle : toTitle"
                    :label="relationship.relationship_type_label"
                    :stacked="true"
                />
            </li>
        </ul>

        <nav
            v-if="isPaged"
            class="pager"
            :aria-label="$gettext('Direct relationship pages')"
        >
            <span
                class="range"
                aria-live="polite"
            >
                {{ rangeLabel }}
            </span>
            <Button
                class="page-button previous"
                icon="pi pi-chevron-left"
                variant="text"
                size="small"
                :aria-label="$gettext('Previous page')"
                :title="$gettext('Previous page')"
                :disabled="pageIndex === 0"
                @click="goToPage(pageIndex - 1)"
            />
            <Button
                class="page-button next"
                icon="pi pi-chevron-right"
                variant="text"
                size="small"
                :aria-label="$gettext('Next page')"
                :title="$gettext('Next page')"
                :disabled="pageIndex >= pageCount - 1"
                @click="goToPage(pageIndex + 1)"
            />
        </nav>
    </div>
</template>

<style scoped>
.direct-relationship-list {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

/* Each relationship takes three lines, so they are set well apart, with a
   divider halfway between */
.direct-relationship-list .relationships {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.direct-relationship-list .relationships .relationship {
    font-size: 1.3rem;
    color: var(--p-text-color);
}

.direct-relationship-list .relationships .relationship + .relationship {
    padding-block-start: 0.6rem;
    border-block-start: 0.0625rem solid var(--p-content-border-color);
}

.direct-relationship-list .pager {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.4rem;
    margin: 0;
}

.direct-relationship-list .pager .range {
    margin-inline-end: auto;
    font-size: 1.2rem;
    color: var(--arches-search-sec-btn-text);
}

.direct-relationship-list .pager .page-button.p-button {
    inline-size: 2.8rem;
    block-size: 2.8rem;
    border-radius: 0.2rem;
    color: var(--arches-search-sec-btn-text);
}

.direct-relationship-list .pager .page-button.p-button:not(:disabled):hover {
    background: var(--arches-search-sec-btn-hover-bg);
    color: var(--p-text-color);
}
</style>
