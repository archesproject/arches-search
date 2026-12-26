<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Skeleton from "openvue/skeleton";

import CytoscapeCanvas from "@/arches_search/RelationshipGraph/components/CytoscapeCanvas.vue";
import GraphControls from "@/arches_search/RelationshipGraph/components/GraphControls.vue";

import { useModelRelationships } from "@/arches_search/AdvancedSearch/composables/useModelRelationships.ts";
import { useQueryBuilder } from "@/arches_search/AdvancedSearch/composables/useQueryBuilder.ts";
import { useFullscreen } from "@/arches_search/RelationshipGraph/composables/useFullscreen.ts";
import { useGraphColors } from "@/arches_search/RelationshipGraph/composables/useGraphColors.ts";

import type {
    ModelLinkField,
    ModelLinkSummary,
} from "@/arches_search/AdvancedSearch/utils/model-relationships.ts";

const OPEN_HELP_EVENT = "open-help" as const;
// How many field names a row shows before it offers to show the rest
const COLLAPSED_FIELD_COUNT = 3;

// One row per direction and model, worded from the chosen model's side
interface LinkRow {
    id: string;
    isOutgoing: boolean;
    directionLabel: string;
    otherName: string;
    otherColor: string;
    relatedGraphSlug: string;
    fieldCountLabel: string;
    fields: ModelLinkField[];
    hiddenFieldCount: number;
}

const { graphSlug } = defineProps<{
    graphSlug: string;
}>();

const emit = defineEmits<{
    (event: typeof OPEN_HELP_EVENT): void;
}>();

const { $gettext, $ngettext } = useGettext();
const { colorFor } = useGraphColors();
const { diagram, isLoading, hasFailed, reload } = useModelRelationships(
    () => graphSlug,
);
const queryBuilder = useQueryBuilder();

const stageElement = ref<HTMLDivElement | null>(null);
const expandedRowIds = ref<Set<string>>(new Set());
const canvasRef = ref<InstanceType<typeof CytoscapeCanvas> | null>(null);
// Read out when a filter is added, since it appears away from the chip
const announcement = ref("");

const {
    isFullscreen,
    isSupported: isFullscreenSupported,
    toggle: toggleFullscreen,
} = useFullscreen(stageElement);

const anchorName = computed<string>(
    () => diagram.value?.nodes.find((node) => node.is_seed)?.name ?? "",
);

const hasRelatedModels = computed<boolean>(
    () => (diagram.value?.nodes.length ?? 0) > 1,
);

const introText = computed<string>(() =>
    $gettext(
        "%{model} resources can be searched by the resources they are linked to. Choose a field below to add a linked resource condition that follows it.",
        { model: anchorName.value },
        true,
    ),
);

const noLinksText = computed<string>(() =>
    $gettext(
        "%{model} has no links to other resource models.",
        { model: anchorName.value },
        true,
    ),
);

const linkRows = computed<LinkRow[]>(() => {
    const currentDiagram = diagram.value;
    if (!currentDiagram) return [];

    const nodesById = new Map(
        currentDiagram.nodes.map((node) => [node.id, node]),
    );
    return currentDiagram.links.flatMap((link: ModelLinkSummary) => {
        const other = nodesById.get(link.relatedGraphId);
        if (!other) return [];
        return [
            {
                id: link.id,
                isOutgoing: link.isOutgoing,
                directionLabel: link.isOutgoing
                    ? $gettext("Links to")
                    : $gettext("Linked from"),
                // Some model names carry stray spaces, which labels would show
                otherName: other.name.trim(),
                otherColor: colorFor(other.model),
                relatedGraphSlug: link.relatedGraphSlug,
                fieldCountLabel: $ngettext(
                    "%{count} field",
                    "%{count} fields",
                    link.fields.length,
                    { count: String(link.fields.length) },
                ),
                fields: link.fields,
                hiddenFieldCount: Math.max(
                    link.fields.length - COLLAPSED_FIELD_COUNT,
                    0,
                ),
            },
        ];
    });
});

// A new model brings new rows, which start collapsed
watch(
    () => graphSlug,
    () => {
        expandedRowIds.value = new Set();
    },
);

// Going to or from full screen changes the room the diagram has, so it is
// fitted to it two frames on, once the browser has resized the stage
watch(isFullscreen, () => {
    void nextTick(() => {
        requestAnimationFrame(() => {
            requestAnimationFrame(() => canvasRef.value?.fitToGraph());
        });
    });
});

function isRowExpanded(rowId: string): boolean {
    return expandedRowIds.value.has(rowId);
}

function visibleFields(row: LinkRow): ModelLinkField[] {
    return isRowExpanded(row.id)
        ? row.fields
        : row.fields.slice(0, COLLAPSED_FIELD_COUNT);
}

function addFilterLabel(row: LinkRow, field: ModelLinkField): string {
    return $gettext(
        "Add linked resource condition: %{field} (%{model})",
        { field: field.label, model: row.otherName },
        true,
    );
}

// Adds a Relationship filter to the top of the query that follows this field,
// as if its model and field had been picked in the Relationship editor
function addRelationshipFilter(row: LinkRow, field: ModelLinkField): void {
    const root = queryBuilder.root.value;
    if (!root) return;

    const groupId = queryBuilder.addRelatedGroup(root.id, {
        targetGraphSlug: row.relatedGraphSlug,
        nodeGraphSlug: field.nodeGraphSlug,
        nodeAlias: field.nodeAlias,
        isInverse: field.isInverse,
    });

    // Cleared first, so adding the same filter twice is read out twice
    announcement.value = "";
    void nextTick(() => {
        announcement.value = $gettext(
            "Added a linked resource condition on %{model} resources, through %{field}.",
            { model: row.otherName, field: field.label },
            true,
        );
        document
            .querySelector(`[data-query-item-id="${groupId}"]`)
            ?.scrollIntoView({ block: "nearest" });
    });
}

function toggleRowLabel(row: LinkRow): string {
    if (isRowExpanded(row.id)) {
        return $gettext("Show fewer");
    }
    return $ngettext(
        "Show %{count} more field",
        "Show %{count} more fields",
        row.hiddenFieldCount,
        { count: String(row.hiddenFieldCount) },
    );
}

function toggleRow(rowId: string): void {
    const nextIds = new Set(expandedRowIds.value);
    if (nextIds.has(rowId)) {
        nextIds.delete(rowId);
    } else {
        nextIds.add(rowId);
    }
    expandedRowIds.value = nextIds;
}
</script>

<template>
    <div class="model-relationships-panel">
        <div class="header">
            <h3 class="title">
                <i
                    aria-hidden="true"
                    class="pi pi-sitemap"
                />
                <span>{{ $gettext("Relationships") }}</span>
            </h3>
            <Button
                class="help-button"
                icon="pi pi-question-circle"
                variant="text"
                :label="$gettext('Help')"
                @click="emit(OPEN_HELP_EVENT)"
            />
        </div>

        <div class="body">
            <template v-if="isLoading && !diagram">
                <Skeleton
                    width="80%"
                    height="1.4rem"
                />
                <Skeleton
                    class="stage-skeleton"
                    height="26rem"
                />
            </template>

            <div
                v-else-if="hasFailed"
                class="state-message"
                role="status"
            >
                <span>{{
                    $gettext("The relationships could not be loaded.")
                }}</span>
                <Button
                    variant="link"
                    :label="$gettext('Try again')"
                    @click="reload()"
                />
            </div>

            <template v-else-if="diagram">
                <p class="intro">{{ introText }}</p>

                <div
                    ref="stageElement"
                    class="graph-stage"
                >
                    <CytoscapeCanvas
                        ref="canvasRef"
                        :nodes="diagram.nodes"
                        :edges="diagram.edges"
                        :path-from-resource-id="null"
                        :shows-details="false"
                    />
                    <GraphControls
                        v-if="hasRelatedModels"
                        :is-fullscreen="isFullscreen"
                        :is-fullscreen-supported="isFullscreenSupported"
                        :can-fit="true"
                        :is-closable="false"
                        @toggle-fullscreen="toggleFullscreen"
                        @fit="canvasRef?.fitToGraph()"
                    />
                </div>

                <p
                    v-if="!hasRelatedModels"
                    class="state-message"
                >
                    {{ noLinksText }}
                </p>

                <section
                    v-else
                    class="links"
                    :aria-label="$gettext('Links to other resource models')"
                >
                    <h4 class="links-title">
                        {{ $gettext("Linked Resources") }}
                    </h4>
                    <ul class="link-list">
                        <li
                            v-for="row in linkRows"
                            :key="row.id"
                            class="link-row"
                        >
                            <span class="link-models">
                                <i
                                    aria-hidden="true"
                                    :class="[
                                        'pi',
                                        row.isOutgoing
                                            ? 'pi-arrow-right'
                                            : 'pi-arrow-left',
                                    ]"
                                    :title="row.directionLabel"
                                />
                                <span class="visually-hidden">{{
                                    row.directionLabel
                                }}</span>
                                <span
                                    class="swatch"
                                    aria-hidden="true"
                                    :style="{ background: row.otherColor }"
                                />
                                <span class="model-name">{{
                                    row.otherName
                                }}</span>
                                <span class="field-count">{{
                                    row.fieldCountLabel
                                }}</span>
                            </span>
                            <ul
                                :id="`link-fields-${row.id}`"
                                class="link-fields"
                                :aria-label="
                                    $gettext('Fields linking to %{model}', {
                                        model: row.otherName,
                                    })
                                "
                            >
                                <li
                                    v-for="field in visibleFields(row)"
                                    :key="field.nodeId"
                                >
                                    <button
                                        class="field-chip"
                                        type="button"
                                        :aria-label="addFilterLabel(row, field)"
                                        @click="
                                            addRelationshipFilter(row, field)
                                        "
                                    >
                                        <i
                                            aria-hidden="true"
                                            class="pi pi-plus"
                                        />
                                        <span>{{ field.label }}</span>
                                    </button>
                                </li>
                            </ul>
                            <Button
                                v-if="row.hiddenFieldCount > 0"
                                class="toggle-fields"
                                variant="link"
                                :icon="
                                    isRowExpanded(row.id)
                                        ? 'pi pi-chevron-up'
                                        : 'pi pi-chevron-down'
                                "
                                :label="toggleRowLabel(row)"
                                :aria-expanded="isRowExpanded(row.id)"
                                :aria-controls="`link-fields-${row.id}`"
                                @click="toggleRow(row.id)"
                            />
                        </li>
                    </ul>
                </section>
            </template>

            <span
                class="visually-hidden"
                aria-live="polite"
                role="status"
                >{{ announcement }}</span
            >
        </div>
    </div>
</template>

<style scoped>
.model-relationships-panel {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    background-color: var(--arches-search-card-bg);
}

/* Matches SidePanelHeader, which the other side panels use */
.model-relationships-panel .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
    gap: 1rem;
    padding: 0.5rem 1rem;
    min-block-size: 4.5rem;
    background: var(--arches-search-page-bg);
    border-block-end: 0.1rem solid var(--p-content-border-color);
}

.model-relationships-panel .header .title {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin: 0;
    color: var(--p-text-color);
    font-size: var(--p-arches-search-font-size);
    font-weight: 600;
}

.model-relationships-panel .header .title .pi {
    color: var(--p-primary-color);
    font-size: 1.2rem;
}

.model-relationships-panel .header .help-button.p-button {
    padding: 0.6rem 1.2rem;
    border-radius: 0.4rem;
    /* Not --p-text-muted-color: on the header background that is under
       WCAG AA's 4.5:1 for text this size. */
    color: var(--arches-search-sec-btn-text);
    font-size: 1.2rem;
    font-weight: 500;
}

.model-relationships-panel .header .help-button.p-button:not(:disabled):hover {
    background: var(--arches-search-sec-btn-hover-bg);
    color: var(--p-text-color);
}

/* Positioned so the visually hidden spans stay inside its scroll area: placed
   against the side panel instead, they stretch it and it scrolls as well */
.model-relationships-panel .body {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1.4rem;
    min-block-size: 0;
    padding: 1.6rem;
    overflow-y: auto;
}

.model-relationships-panel .body .intro {
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.3rem;
    line-height: 1.35;
}

.model-relationships-panel .body .graph-stage {
    position: relative;
    flex-shrink: 0;
    block-size: 26rem;
    overflow: hidden;
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.4rem;
    /* Without one, the full screen shows what is behind it */
    background-color: var(--arches-search-page-bg);
}

.model-relationships-panel .body .state-message {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.3rem;
}

.model-relationships-panel .body .links {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
}

.model-relationships-panel .body .links .links-title {
    margin: 0;
    color: var(--p-text-color);
    font-size: 1.3rem;
    font-weight: 700;
}

.model-relationships-panel .body .links .link-list {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.model-relationships-panel .body .links .link-row {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding-block-end: 0.8rem;
    border-block-end: 0.1rem solid var(--arches-search-card-border);
}

.model-relationships-panel .body .links .link-models {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    color: var(--p-text-color);
    font-size: 1.3rem;
    font-weight: 600;
}

.model-relationships-panel .body .links .link-models .pi {
    color: var(--p-text-muted-color);
    font-size: 1.1rem;
}

.model-relationships-panel .body .links .swatch {
    inline-size: 0.9rem;
    block-size: 0.9rem;
    border-radius: 50%;
}

.model-relationships-panel .body .links .link-models .field-count {
    margin-inline-start: auto;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 500;
}

.model-relationships-panel .visually-hidden {
    position: absolute;
    inline-size: 0.1rem;
    block-size: 0.1rem;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
}

/* Some models link through a score of fields, so a row shows the first few
   and offers the rest */
.model-relationships-panel .body .links .link-fields {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

/* Each field adds a Relationship filter. The border is the icon-button
   token, so the chip reads as something to press (WCAG 1.4.11, 3:1). */
.model-relationships-panel .body .links .field-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding-block: 0.3rem;
    padding-inline: 0.8rem;
    border: 0.1rem solid var(--arches-search-icon-btn-border);
    border-radius: var(--arches-search-radius-pill);
    background: var(--arches-search-page-bg);
    color: var(--arches-search-sec-btn-text);
    font-size: 1.15rem;
    line-height: 1.4;
    cursor: pointer;
    transition:
        background-color 0.15s,
        border-color 0.15s,
        color 0.15s;
}

.model-relationships-panel .body .links .field-chip .pi {
    font-size: 0.9rem;
}

.model-relationships-panel .body .links .field-chip:hover {
    border: 0.1rem solid var(--p-primary-color);
    background: var(--arches-search-primary-muted-bg);
    color: var(--p-primary-color);
}

/* Arches core forces a #005ecc ring on every button with !important, which
   is under 3:1 on the dark panel, so this one needs !important too */
.model-relationships-panel .body .links .field-chip:focus-visible {
    outline: 0.2rem solid var(--p-primary-color) !important;
    outline-offset: 0.2rem !important;
}

.model-relationships-panel .body .links .toggle-fields.p-button {
    align-self: flex-start;
    gap: 0.4rem;
    padding: 0;
    color: var(--p-primary-color);
    font-size: 1.15rem;
    font-weight: 600;
    text-decoration: none;
}

.model-relationships-panel
    .body
    .links
    .toggle-fields.p-button
    :deep(.p-button-icon) {
    font-size: 1rem;
}
</style>
