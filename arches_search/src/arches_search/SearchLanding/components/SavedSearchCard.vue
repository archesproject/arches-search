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
const isActionsMenuOpen = ref(false);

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
                :aria-expanded="isActionsMenuOpen"
                :aria-label="
                    interpolate($gettext('More actions for %{name}'), { name })
                "
                @click="toggleActionsMenu"
            />
            <Menu
                ref="actionsMenu"
                :model="menuItems"
                :popup="true"
                @show="isActionsMenuOpen = true"
                @hide="isActionsMenuOpen = false"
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
    /* Keeps the title clear of the actions button: its 2.5rem, less the
       card's 1.8rem padding, plus its 1.2rem inset and 0.8rem to spare */
    padding-inline-end: 2.7rem;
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

/* Always on show, so it can be found without a mouse to hover with, and
   outlined, so it reads as a button and not as part of the card's text.
   2.5rem (25px at this page's 10px root) clears the 24px minimum target of
   WCAG 2.2's 2.5.8; it should not go smaller. */
.saved-search-card .saved-search-card-menu-button.p-button {
    position: absolute;
    inset-block-start: 1.2rem;
    inset-inline-end: 1.2rem;
    z-index: 1;
    inline-size: 2.5rem;
    block-size: 2.5rem;
    padding: 0;
    border: 0.1rem solid var(--arches-search-icon-btn-border);
    border-radius: 0.4rem;
    background: var(--arches-search-card-bg);
    color: var(--arches-search-sec-btn-text);
    transition:
        background-color 0.15s,
        border-color 0.15s,
        color 0.15s;
}

.saved-search-card
    .saved-search-card-menu-button.p-button
    :deep(.p-button-icon) {
    font-size: 1.4rem;
}

/* The full border, not just its color: the theme's hover rule sets the border
   shorthand to 1px, which would otherwise resize the button */
.saved-search-card
    .saved-search-card-menu-button.p-button:not(:disabled):hover {
    border: 0.1rem solid var(--p-text-color);
    background: var(--arches-search-sec-btn-hover-bg);
    color: var(--p-text-color);
}

/* Open wins over hover, as the pointer is usually still on the button */
.saved-search-card
    .saved-search-card-menu-button.p-button[aria-expanded="true"],
.saved-search-card
    .saved-search-card-menu-button.p-button[aria-expanded="true"]:not(
        :disabled
    ):hover {
    border: 0.1rem solid var(--p-primary-color);
    background: var(--arches-search-primary-muted-bg);
    color: var(--p-primary-color);
}

/* Arches core draws every button's focus ring as a fixed 2px #005ecc inset,
   with !important. On the dark theme's card that is 2.95:1, under the 3:1
   WCAG 2.2 asks of a focus indicator, so this ring has to be !important too.
   The primary color is at least 7:1 against the card in both themes. */
.saved-search-card .saved-search-card-menu-button.p-button:focus-visible {
    outline: 0.2rem solid var(--p-primary-color) !important;
    outline-offset: 0.2rem !important;
    box-shadow: none;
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
