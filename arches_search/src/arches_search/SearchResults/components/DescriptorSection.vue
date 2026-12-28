<script setup lang="ts">
import { computed, inject } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Tag from "openvue/tag";

import arches from "arches";

import { generateArchesURL } from "@/arches_vue_components/application";
import {
    isPanelOpenFor,
    REPORT_PANEL_ID,
    useResultPanels,
} from "@/arches_search/ResultPanels/result-panels.ts";
import { useRelatedResourceIds } from "@/arches_search/SimpleSearch/composables/useRelatedResourceIds.ts";
import { useResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";
import { cleanDescription } from "@/arches_search/utils/resource-description.ts";

import type { Ref } from "vue";
import type { SectionContent } from "@/arches_modular_reports/ModularReport/types.ts";
import type { RelatedResource } from "@/arches_search/SimpleSearch/composables/useSidePanel.ts";
import type {
    ResourceDescriptorData,
    ResourceInstanceLifecycleState,
} from "@/arches_search/SearchResults/types.ts";

const LIFECYCLE_SEVERITY_WARN = "warn" as const;
const LIFECYCLE_SEVERITY_SUCCESS = "success" as const;
const LIFECYCLE_SEVERITY_SECONDARY = "secondary" as const;
const SELECTED_ON_MAP_ICON = "pi pi-map-marker";
const SELECTED_REPORT_ICON = "pi pi-file";

defineProps<{
    component: SectionContent;
}>();

const resourceInstanceId = inject("resourceInstanceId") as string;
const descriptorData = inject("descriptorData") as Ref<
    ResourceDescriptorData | null | undefined
>;
const lifecycleState = inject(
    "lifecycleState",
) as Ref<ResourceInstanceLifecycleState | null>;
const graphSlug = inject("searchResultGraphSlug", null) as Ref<
    string | null
> | null;
const viewRelatedResource = inject<
    ((resource: RelatedResource) => void) | null
>("viewRelatedResource", null);
const resultPanels = useResultPanels();
const resultsMapSelection = useResultsMapSelection();
const relatedResourceIds = useRelatedResourceIds();
const { $gettext } = useGettext();

const canShowOnMap = computed<boolean>(
    () =>
        resultsMapSelection !== null &&
        descriptorData.value?.has_geometry === true,
);

// Without a result panel host, or before the result's model is known, View
// Report opens the report in a new tab instead.
const canOpenReportPanel = computed<boolean>(
    () =>
        resultPanels?.hasPanel(REPORT_PANEL_ID) === true &&
        Boolean(graphSlug?.value),
);

const isReportPanelOpen = computed<boolean>(() =>
    isPanelOpenFor(resultPanels, resourceInstanceId, REPORT_PANEL_ID),
);

const isSelectedOnMap = computed<boolean>(
    () => resultsMapSelection?.selectedResourceId.value === resourceInstanceId,
);

const isShownInRelated = computed<boolean>(
    () => relatedResourceIds?.value.includes(resourceInstanceId) === true,
);

// Shown after Show on map or View Report. Not on the pinned card, whose
// header already says it is selected on the map.
const shouldShowSelectedTag = computed<boolean>(
    () =>
        resultsMapSelection?.pinnedResourceId.value !== resourceInstanceId &&
        (isSelectedOnMap.value || isReportPanelOpen.value),
);

const selectedTagIcon = computed<string>(() =>
    isSelectedOnMap.value ? SELECTED_ON_MAP_ICON : SELECTED_REPORT_ICON,
);

const activeDescriptors = computed(function () {
    return descriptorData?.value?.descriptors?.[arches.activeLanguage];
});

const resourceDisplayName = computed<string>(function () {
    return activeDescriptors.value?.name || $gettext("Unnamed Resource");
});

const resourceDescriptionText = computed<string>(function () {
    return cleanDescription(activeDescriptors.value?.description);
});

const resourceEditorLink = computed<string>(function () {
    return generateArchesURL("arches:resource_editor", {
        resourceid: resourceInstanceId,
    });
});

const resourceReportLink = computed<string>(function () {
    return generateArchesURL("arches:resource_report", {
        resourceid: resourceInstanceId,
    });
});

const lifecycleSeverity = computed<
    | typeof LIFECYCLE_SEVERITY_WARN
    | typeof LIFECYCLE_SEVERITY_SUCCESS
    | typeof LIFECYCLE_SEVERITY_SECONDARY
>(() => {
    const state = lifecycleState?.value;
    if (!state) {
        return LIFECYCLE_SEVERITY_SECONDARY;
    }
    if (state.can_delete_resource_instances) {
        return LIFECYCLE_SEVERITY_WARN;
    }
    if (state.can_edit_resource_instances) {
        return LIFECYCLE_SEVERITY_SUCCESS;
    }
    return LIFECYCLE_SEVERITY_SECONDARY;
});

function toggleReportPanel(): void {
    if (!resultPanels || !graphSlug?.value) {
        return;
    }
    if (isReportPanelOpen.value) {
        resultPanels.close();
        return;
    }
    resultPanels.open(REPORT_PANEL_ID, {
        resourceInstanceId,
        graphSlug: graphSlug.value,
        displayName: resourceDisplayName.value,
    });
}

function onViewRelated(): void {
    viewRelatedResource?.({
        id: resourceInstanceId,
        title: resourceDisplayName.value,
    });
}

function onShowOnMap(): void {
    resultsMapSelection?.showOnMap(resourceInstanceId);
}

function prefetchLocation(): void {
    resultsMapSelection
        ?.loadResourceDescriptor(resourceInstanceId)
        .catch(() => {});
}
</script>

<template>
    <div class="descriptor-section">
        <div class="descriptor-section-content">
            <div class="descriptor-section-title-row">
                <a
                    :href="resourceReportLink"
                    target="_blank"
                    class="descriptor-section-title"
                >
                    {{ resourceDisplayName }}
                </a>
                <Tag
                    v-if="lifecycleState"
                    class="descriptor-section-lifecycle-tag"
                    :severity="lifecycleSeverity"
                    :value="lifecycleState.name"
                    :rounded="true"
                />
                <Tag
                    v-if="shouldShowSelectedTag"
                    class="descriptor-section-selected-tag"
                    :icon="selectedTagIcon"
                    :value="$gettext('Selected')"
                    :rounded="true"
                />
            </div>

            <div class="descriptor-section-description">
                <span class="descriptor-section-description-label">
                    {{ $gettext("Description:") }}
                </span>
                <span v-if="resourceDescriptionText">{{
                    resourceDescriptionText
                }}</span>
                <span
                    v-else
                    class="descriptor-section-description-missing"
                >
                    {{ $gettext("No description specified") }}
                </span>
            </div>

            <div class="descriptor-section-actions">
                <Button
                    v-if="canOpenReportPanel"
                    class="descriptor-section-view-report-action"
                    icon="pi pi-file"
                    variant="link"
                    :class="{
                        'descriptor-section-action-active': isReportPanelOpen,
                    }"
                    :aria-pressed="isReportPanelOpen"
                    :label="$gettext('View Report')"
                    @click="toggleReportPanel"
                />
                <Button
                    v-else
                    as="a"
                    class="descriptor-section-view-report-action"
                    icon="pi pi-external-link"
                    target="_blank"
                    variant="link"
                    :href="resourceReportLink"
                    :label="$gettext('View Report')"
                />
                <Button
                    v-if="canShowOnMap"
                    class="descriptor-section-show-on-map-action"
                    icon="pi pi-map-marker"
                    variant="link"
                    :class="{
                        'descriptor-section-action-active': isSelectedOnMap,
                    }"
                    :label="$gettext('Show on map')"
                    @click="onShowOnMap"
                    @focus="prefetchLocation"
                    @pointerenter="prefetchLocation"
                />
                <Button
                    as="a"
                    icon="pi pi-wrench"
                    target="_blank"
                    variant="link"
                    :href="resourceEditorLink"
                    :label="$gettext('Edit')"
                />
                <Button
                    v-if="viewRelatedResource"
                    class="descriptor-section-related-action"
                    icon="pi pi-sitemap"
                    variant="link"
                    :class="{
                        'descriptor-section-action-active': isShownInRelated,
                    }"
                    :label="$gettext('Related')"
                    @click="onViewRelated"
                />
            </div>
        </div>
    </div>
</template>

<style scoped>
.descriptor-section {
    display: flex;
    flex-direction: column;
}

.descriptor-section-content {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    flex: 1;
    min-inline-size: 0;
    padding: 1.5rem 2rem;
}

.descriptor-section-title-row {
    display: flex;
    align-items: baseline;
    gap: 1rem;
    flex-wrap: wrap;
}

.descriptor-section-title {
    font-size: 1.5rem;
    font-weight: 600;
    color: var(--p-text-muted-color);
    text-decoration: none;
    line-height: 1.3;
}

.descriptor-section-title:hover {
    text-decoration: underline;
}

.descriptor-section-lifecycle-tag.p-tag,
.descriptor-section-selected-tag.p-tag {
    font-size: 1rem;
    padding: 0.2rem 0.8rem;
    font-weight: 600;
    flex-shrink: 0;
}

.descriptor-section-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.2rem;
    margin-block-start: 0.2rem;
}

.descriptor-section-actions :deep(.p-button) {
    font-size: 1.2rem;
    padding: 0.3rem 0.8rem;
    color: var(--p-text-muted-color);
    text-decoration: none;
}

.descriptor-section-actions :deep(.p-button-label) {
    font-weight: 600;
    white-space: nowrap;
}

.descriptor-section-actions :deep(.p-button-icon) {
    font-size: 1.1rem;
}

.descriptor-section-actions
    :deep(.descriptor-section-view-report-action.p-button .p-button-label) {
    font-weight: 600;
}

/* While the card's report is open, it is selected on the map, or it is in the
   related resources panel */
.descriptor-section-actions :deep(.descriptor-section-action-active.p-button) {
    background: var(--p-highlight-background);
    color: var(--p-highlight-color);
}

.descriptor-section-description {
    font-size: 1.2rem;
    color: var(--p-text-muted-color);
    line-height: 1.4;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

/* Already muted, like the description, so set apart by its slant */
.descriptor-section-description-missing {
    font-style: italic;
}

.descriptor-section-description-label {
    font-weight: 600;
    color: var(--p-text-muted-color);
    margin-inline-end: 0.4rem;
    font-size: 1.1rem;
    text-transform: uppercase;
    letter-spacing: 0.044rem;
}
</style>
