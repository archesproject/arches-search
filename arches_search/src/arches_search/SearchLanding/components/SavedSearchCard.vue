<script setup lang="ts">
import { computed, ref, useTemplateRef } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Menu from "openvue/menu";

import { splitByMatch } from "@/arches_search/SearchLanding/saved-searches.ts";

import type { MenuItem } from "openvue/menuitem";
import type { TextSegment } from "@/arches_search/SearchLanding/saved-searches.ts";

const RUN_EVENT = "run" as const;
const DELETE_EVENT = "delete" as const;
const DATE_FORMAT: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "short",
    day: "numeric",
};

const {
    name,
    description,
    createdAt,
    isDynamic,
    ownerName = null,
    canDelete = false,
    filterText = "",
} = defineProps<{
    name: string;
    description: string;
    createdAt: string;
    isDynamic: boolean;
    ownerName?: string | null;
    canDelete?: boolean;
    filterText?: string;
}>();

const emit = defineEmits<{
    (event: typeof RUN_EVENT): void;
    (event: typeof DELETE_EVENT): void;
}>();

const { $gettext, interpolate } = useGettext();
const actionsMenu = useTemplateRef("actionsMenu");

const isConfirmingDelete = ref(false);

const nameSegments = computed<TextSegment[]>(() =>
    splitByMatch(name, filterText),
);
const descriptionSegments = computed<TextSegment[]>(() =>
    splitByMatch(description ?? "", filterText),
);
const savedOnLabel = computed<string>(() =>
    interpolate($gettext("Saved %{date}"), {
        date: new Date(createdAt).toLocaleDateString(undefined, DATE_FORMAT),
    }),
);
const queryTypeIcon = computed<string>(() =>
    isDynamic ? "pi pi-bolt" : "pi pi-database",
);
const queryTypeLabel = computed<string>(() =>
    isDynamic ? $gettext("Dynamic query") : $gettext("Saved results"),
);
const ownerInitial = computed<string>(() =>
    (ownerName ?? "").charAt(0).toLocaleUpperCase(),
);
const menuItems = computed<MenuItem[]>(() => [
    ...(isDynamic
        ? [
              {
                  label: $gettext("Run search"),
                  icon: "pi pi-play",
                  command: () => emit(RUN_EVENT),
              },
          ]
        : []),
    {
        label: $gettext("Delete"),
        icon: "pi pi-trash",
        class: "saved-search-card-menu-delete",
        command: () => {
            isConfirmingDelete.value = true;
        },
    },
]);

function toggleActionsMenu(event: Event): void {
    actionsMenu.value?.toggle(event);
}

function confirmDelete(): void {
    isConfirmingDelete.value = false;
    emit(DELETE_EVENT);
}
</script>

<template>
    <article
        class="saved-search-card"
        :class="{ 'saved-search-card-unavailable': !isDynamic }"
    >
        <span class="saved-search-card-header">
            <span
                class="saved-search-card-icon"
                :class="
                    isDynamic
                        ? 'saved-search-card-icon-dynamic'
                        : 'saved-search-card-icon-snapshot'
                "
                aria-hidden="true"
            >
                <i :class="queryTypeIcon" />
            </span>
            <span class="saved-search-card-identity">
                <button
                    v-if="isDynamic"
                    class="saved-search-card-name saved-search-card-run-target"
                    type="button"
                    :aria-label="interpolate($gettext('Run %{name}'), { name })"
                    @click="emit(RUN_EVENT)"
                >
                    <template
                        v-for="(segment, segmentIndex) in nameSegments"
                        :key="segmentIndex"
                    >
                        <mark v-if="segment.isMatch">{{ segment.text }}</mark>
                        <span v-else>{{ segment.text }}</span>
                    </template>
                </button>
                <span
                    v-else
                    class="saved-search-card-name"
                >
                    <template
                        v-for="(segment, segmentIndex) in nameSegments"
                        :key="segmentIndex"
                    >
                        <mark v-if="segment.isMatch">{{ segment.text }}</mark>
                        <span v-else>{{ segment.text }}</span>
                    </template>
                </span>
                <span class="saved-search-card-meta">{{ savedOnLabel }}</span>
            </span>
        </span>

        <template v-if="canDelete">
            <Button
                class="saved-search-card-menu-button"
                icon="pi pi-ellipsis-h"
                severity="secondary"
                size="small"
                type="button"
                variant="text"
                aria-haspopup="true"
                :aria-label="
                    interpolate($gettext('More actions for %{name}'), { name })
                "
                @click="toggleActionsMenu"
            />
            <Menu
                ref="actionsMenu"
                :model="menuItems"
                :popup="true"
            />
        </template>

        <p
            v-if="description"
            class="saved-search-card-desc"
        >
            <template
                v-for="(segment, segmentIndex) in descriptionSegments"
                :key="segmentIndex"
            >
                <mark v-if="segment.isMatch">{{ segment.text }}</mark>
                <span v-else>{{ segment.text }}</span>
            </template>
        </p>
        <p
            v-else
            class="saved-search-card-desc saved-search-card-desc-empty"
        >
            {{ $gettext("No description provided") }}
        </p>

        <div
            v-if="isConfirmingDelete"
            class="saved-search-card-confirm"
            role="alert"
        >
            <span class="saved-search-card-confirm-text">
                {{ interpolate($gettext("Delete “%{name}”?"), { name }) }}
            </span>
            <Button
                size="small"
                severity="secondary"
                type="button"
                variant="outlined"
                :label="$gettext('Cancel')"
                @click="isConfirmingDelete = false"
            />
            <Button
                size="small"
                severity="danger"
                type="button"
                :label="$gettext('Delete')"
                @click="confirmDelete"
            />
        </div>
        <div
            v-else
            class="saved-search-card-footer"
        >
            <span class="saved-search-card-tag">
                <i :class="queryTypeIcon" />
                <span>{{ queryTypeLabel }}</span>
            </span>
            <span
                v-if="ownerName"
                class="saved-search-card-owner"
            >
                <span
                    class="saved-search-card-avatar"
                    aria-hidden="true"
                >
                    {{ ownerInitial }}
                </span>
                <span>{{ ownerName }}</span>
            </span>
            <span
                v-if="isDynamic"
                class="saved-search-card-run-hint"
                aria-hidden="true"
            >
                <i class="pi pi-play" />
                <span>{{ $gettext("Run search") }}</span>
            </span>
            <span
                v-else
                class="saved-search-card-owner saved-search-card-unavailable-note"
            >
                <i class="pi pi-lock" />
                <span>{{ $gettext("Not available yet") }}</span>
            </span>
        </div>
    </article>
</template>

<style scoped>
.saved-search-card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding-block: 1.6rem 1.8rem;
    padding-inline: 1.8rem;
    border: 0.15rem solid var(--arches-search-card-border);
    border-radius: var(--arches-search-model-card-radius);
    background: var(--arches-search-card-bg);
    color: var(--arches-search-sec-btn-text);
    transition:
        box-shadow 0.15s,
        transform 0.15s,
        border-color 0.15s;
}

.saved-search-card:not(.saved-search-card-unavailable):hover,
.saved-search-card:has(.saved-search-card-run-target:focus-visible) {
    box-shadow: var(--arches-search-card-shadow-hover);
    transform: translateY(-0.2rem);
    border-color: var(--p-primary-color);
}

.saved-search-card .saved-search-card-header {
    display: flex;
    align-items: center;
    gap: 1.2rem;
    padding-inline-end: 2.4rem;
}

.saved-search-card .saved-search-card-icon {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    inline-size: 3.8rem;
    block-size: 3.8rem;
    border-radius: var(--arches-search-model-icon-radius);
    color: var(--arches-search-model-icon-text);
}

.saved-search-card .saved-search-card-icon .pi {
    font-size: 1.6rem;
}

.saved-search-card .saved-search-card-icon-dynamic {
    background: var(--arches-search-saved-search-dynamic-icon-bg);
}

.saved-search-card .saved-search-card-icon-snapshot {
    background: var(--arches-search-saved-search-snapshot-icon-bg);
}

.saved-search-card .saved-search-card-identity {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    min-inline-size: 0;
}

.saved-search-card .saved-search-card-name {
    padding: 0;
    border: none;
    background: none;
    color: var(--p-text-color);
    font: inherit;
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.25;
    text-align: start;
    overflow-wrap: anywhere;
}

/* The name button covers the whole card, so the card is one click target
   while the actions menu stays a separate button above it. */
.saved-search-card .saved-search-card-run-target {
    cursor: pointer;
}

.saved-search-card .saved-search-card-run-target::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: var(--arches-search-model-card-radius);
}

.saved-search-card .saved-search-card-run-target:focus-visible {
    outline: none;
}

.saved-search-card .saved-search-card-meta {
    color: var(--p-text-muted-color);
    font-size: 1.15rem;
}

.saved-search-card .saved-search-card-menu-button {
    position: absolute;
    inset-block-start: 1.2rem;
    inset-inline-end: 1.2rem;
    z-index: 1;
    opacity: 0;
    transition: opacity 0.15s;
}

.saved-search-card:hover .saved-search-card-menu-button,
.saved-search-card:focus-within .saved-search-card-menu-button,
.saved-search-card .saved-search-card-menu-button[aria-expanded="true"] {
    opacity: 1;
}

.saved-search-card .saved-search-card-desc {
    display: -webkit-box;
    margin: 0;
    padding-block-start: 1rem;
    overflow: hidden;
    border-block-start: 0.1rem solid var(--arches-search-card-border);
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    line-height: 1.55;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 4;
    line-clamp: 4;
}

.saved-search-card .saved-search-card-desc-empty {
    font-style: italic;
}

.saved-search-card mark {
    border-radius: 0.2rem;
    background: var(--arches-search-saved-search-match-bg);
    color: inherit;
}

.saved-search-card .saved-search-card-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem;
    margin-block-start: auto;
}

.saved-search-card .saved-search-card-tag {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding-block: 0.4rem;
    padding-inline: 1rem;
    border-radius: var(--arches-search-radius-pill);
    background: var(--arches-search-filter-resource-type-bg);
    color: var(--arches-search-filter-resource-type-text);
    font-size: 1rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
}

.saved-search-card .saved-search-card-tag .pi {
    font-size: 0.9rem;
}

.saved-search-card .saved-search-card-owner {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--p-text-muted-color);
    font-size: 1.15rem;
}

.saved-search-card .saved-search-card-avatar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 2rem;
    block-size: 2rem;
    border-radius: 50%;
    background: var(--arches-search-primary-muted-bg);
    color: var(--p-primary-color);
    font-size: 1rem;
    font-weight: 700;
}

.saved-search-card .saved-search-card-run-hint {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    margin-inline-start: auto;
    color: var(--p-primary-color);
    font-size: 1.2rem;
    font-weight: 600;
    opacity: 0;
    transition: opacity 0.15s;
}

.saved-search-card:hover .saved-search-card-run-hint,
.saved-search-card:has(.saved-search-card-run-target:focus-visible)
    .saved-search-card-run-hint {
    opacity: 1;
}

.saved-search-card .saved-search-card-confirm {
    position: relative;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem;
    margin-block-start: auto;
    padding-block: 0.8rem;
    padding-inline: 1rem;
    border-radius: 0.2rem;
    background: var(--arches-search-saved-search-delete-bg);
    color: var(--p-text-color);
    font-size: 1.2rem;
}

.saved-search-card .saved-search-card-confirm-text {
    flex: 1 1 auto;
}

.saved-search-card .saved-search-card-confirm .p-button {
    padding-block: 0.4rem;
    padding-inline: 1rem;
    border-radius: 0.2rem;
    font-size: 1.2rem;
}
</style>

<!-- The popup menu is appended to <body>, outside this component's scope. -->
<style>
.saved-search-card-menu-delete .p-menu-item-label,
.saved-search-card-menu-delete .p-menu-item-icon {
    color: var(--arches-search-saved-search-delete-text);
}
</style>
