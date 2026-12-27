<script setup lang="ts">
import { computed, ref, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import InputText from "openvue/inputtext";
import RadioButton from "openvue/radiobutton";

import SidePanelHeader from "@/arches_search/SimpleSearch/components/SidePanelHeader.vue";

import { fetchExportFormats } from "@/arches_search/SimpleSearch/api.ts";
import {
    EXPORT_CONCEPTS_AS_LABELS,
    EXPORT_CONCEPTS_AS_UUIDS,
    EXPORT_STATE_IDLE,
    EXPORT_STATE_PENDING,
} from "@/arches_search/SimpleSearch/types.ts";
import type {
    ExportConceptsAs,
    ExportFormat,
    ExportRequest,
    ExportState,
} from "@/arches_search/SimpleSearch/types.ts";

const CLOSE_EVENT = "close" as const;
const EXPORT_EVENT = "export" as const;

const {
    hasSingleGraph = true,
    exportState = EXPORT_STATE_IDLE,
    resultCount,
} = defineProps<{
    // Bulk Data Manager exporters operate on a single resource model.
    hasSingleGraph?: boolean;
    exportState?: ExportState;
    resultCount: number;
}>();

const emit = defineEmits<{
    (event: typeof EXPORT_EVENT, request: ExportRequest): void;
    (event: typeof CLOSE_EVENT): void;
}>();

const { $gettext } = useGettext();

const formats = ref<ExportFormat[]>([]);
const isLoadingFormats = ref(true);
const formatsLoadFailed = ref(false);
const selectedFormatSlug = ref<string | null>(null);
const exportConceptsAs = ref<ExportConceptsAs>(EXPORT_CONCEPTS_AS_LABELS);
const filename = ref("search_export");

const selectedFormat = computed<ExportFormat | undefined>(() =>
    formats.value.find((format) => format.slug === selectedFormatSlug.value),
);

const isExporting = computed<boolean>(
    () => exportState === EXPORT_STATE_PENDING,
);

const exportButtonLabel = computed<string>(() => {
    if (isExporting.value) {
        return $gettext("Exporting...");
    }
    return $gettext("Export");
});

const canExport = computed<boolean>(
    () =>
        hasSingleGraph &&
        selectedFormat.value !== undefined &&
        !isExporting.value &&
        resultCount > 0 &&
        filename.value.trim() !== "",
);

watchEffect(async () => {
    await loadFormats();
});

async function loadFormats(): Promise<void> {
    isLoadingFormats.value = true;
    formatsLoadFailed.value = false;
    try {
        formats.value = await fetchExportFormats();
        selectedFormatSlug.value = formats.value[0]?.slug ?? null;
    } catch {
        formats.value = [];
        formatsLoadFailed.value = true;
    } finally {
        isLoadingFormats.value = false;
    }
}

function onExport(): void {
    if (!canExport.value || !selectedFormat.value) return;
    emit(EXPORT_EVENT, {
        format: selectedFormat.value.slug,
        filename: filename.value.trim(),
        exportConceptsAs: exportConceptsAs.value,
    });
}
</script>

<template>
    <div class="export-results-panel">
        <SidePanelHeader
            icon="pi pi-download"
            :title="$gettext('Export Search Results')"
            @close="emit(CLOSE_EVENT)"
        />

        <div class="export-form">
            <div class="export-messages">
                <div class="export-summary">
                    <i class="pi pi-database" />
                    <span>
                        {{
                            $gettext("%{count} results will be exported", {
                                count: String(resultCount),
                            })
                        }}
                    </span>
                </div>

                <div
                    v-if="!hasSingleGraph"
                    class="export-notice"
                >
                    <i class="pi pi-info-circle" />
                    <span>
                        {{
                            $gettext(
                                "Select a single resource type to export results.",
                            )
                        }}
                    </span>
                </div>
            </div>

            <fieldset
                class="export-field"
                :disabled="!hasSingleGraph"
            >
                <legend class="export-label">
                    {{ $gettext("Format") }}
                </legend>
                <span
                    v-if="isLoadingFormats"
                    class="format-status"
                >
                    {{ $gettext("Loading...") }}
                </span>
                <span
                    v-else-if="formatsLoadFailed"
                    class="format-status"
                >
                    {{ $gettext("Export formats could not be loaded.") }}
                </span>
                <span
                    v-else-if="formats.length === 0"
                    class="format-status"
                >
                    {{ $gettext("No export formats are available to you.") }}
                </span>
                <label
                    v-for="format in formats"
                    v-else
                    :key="format.slug"
                    class="format-option"
                    :for="`export-format-${format.slug}`"
                    :class="{ selected: selectedFormatSlug === format.slug }"
                >
                    <span class="format-option-header">
                        <RadioButton
                            v-model="selectedFormatSlug"
                            name="exportFormat"
                            :input-id="`export-format-${format.slug}`"
                            :value="format.slug"
                        />
                        <span class="format-option-name">
                            {{ format.name }}
                        </span>
                    </span>
                    <span
                        v-if="format.description"
                        class="format-option-description"
                    >
                        {{ format.description }}
                    </span>
                </label>
            </fieldset>

            <fieldset
                v-if="selectedFormat?.offersExportConceptsAs"
                class="export-field"
                :disabled="!hasSingleGraph"
            >
                <legend class="export-label">
                    {{ $gettext("Export concepts as") }}
                </legend>
                <div class="concepts-options">
                    <span class="concepts-option">
                        <RadioButton
                            v-model="exportConceptsAs"
                            name="exportConceptsAs"
                            input-id="export-concepts-labels"
                            :value="EXPORT_CONCEPTS_AS_LABELS"
                        />
                        <label for="export-concepts-labels">
                            {{ $gettext("Labels") }}
                        </label>
                    </span>
                    <span class="concepts-option">
                        <RadioButton
                            v-model="exportConceptsAs"
                            name="exportConceptsAs"
                            input-id="export-concepts-uuids"
                            :value="EXPORT_CONCEPTS_AS_UUIDS"
                        />
                        <label for="export-concepts-uuids">
                            {{ $gettext("UUIDs") }}
                        </label>
                    </span>
                </div>
            </fieldset>

            <div class="export-field">
                <label
                    for="export-filename"
                    class="export-label"
                >
                    {{ $gettext("File name") }}
                </label>
                <InputText
                    id="export-filename"
                    v-model="filename"
                    class="export-input"
                    :fluid="true"
                    :disabled="!hasSingleGraph"
                    @keydown.enter="onExport"
                />
            </div>

            <div class="export-actions">
                <Button
                    class="export-btn"
                    icon="pi pi-download"
                    :label="exportButtonLabel"
                    :loading="isExporting"
                    :disabled="!canExport"
                    @click="onExport"
                />
            </div>
        </div>
    </div>
</template>

<style scoped>
.export-results-panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    font-size: var(--p-arches-search-font-size);
    background: var(--arches-search-card-bg);
}

.export-form {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    padding: 2rem;
    overflow-y: auto;
}

/* The notice reads as part of the summary, so the two sit close together */
.export-messages {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
}

.export-summary,
.export-notice {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding: 0.8rem 1.2rem;
    border-radius: 0.6rem;
    font-size: 1.3rem;
    color: var(--p-text-color);
}

.export-summary {
    background: var(--p-surface-100);
}

.export-summary .pi,
.export-notice .pi {
    color: var(--p-primary-color);
}

.export-notice {
    border: 0.1rem solid var(--p-content-border-color);
    border-radius: 0.2rem;
    background: var(--arches-search-page-bg);
}

.export-field {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin: 0;
    padding: 0;
    border: none;
    min-inline-size: 0;
}

.export-label {
    padding: 0;
    margin-block-end: 0.2rem;
    font-size: 1.2rem;
    font-weight: 600;
    color: var(--p-text-muted-color);
    text-transform: uppercase;
    letter-spacing: 0.048rem;
}

:deep(.export-input .p-inputtext),
:deep(.export-input) {
    font-size: 1.2rem;
    border-radius: 0.2rem;
    /* White in the light theme, the card surface in the dark one */
    background: var(--arches-search-card-bg);
}

/* PrimeVue grays a disabled field's background; it stays white, and its
   muted text alone says it is disabled (4.76:1, still within WCAG AA) */
.export-field :deep(.export-input.p-inputtext:disabled) {
    background: var(--arches-search-card-bg);
}

/* The radio button takes the first column, and the name and description share
   the second, so the description lines up under the name */
.format-option {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 0.4rem 0.6rem;
    padding: 0.625rem 0.75rem;
    border: 0.15rem solid var(--p-content-border-color);
    border-radius: 0.2rem;
    background: var(--arches-search-page-bg);
    cursor: pointer;
    transition:
        border-color 0.12s,
        box-shadow 0.12s;
}

.format-option:hover,
.format-option.selected {
    border-color: var(--p-primary-color);
}

.format-option:hover {
    box-shadow: var(--arches-search-item-hover-shadow);
}

.export-field:disabled .format-option {
    cursor: not-allowed;
    opacity: 0.6;
}

/* Its radio button and name are placed in the option's grid directly */
.format-option-header {
    display: contents;
}

.format-option-name {
    font-size: 1.3rem;
}

.concepts-options {
    display: flex;
    gap: 2rem;
    font-size: 1.3rem;
}

.concepts-option {
    display: inline-flex;
    align-items: center;
    gap: 0.6rem;
}

.concepts-option label {
    cursor: pointer;
}

/* Not --p-text-muted-color: on a format option's background that is 4.44:1,
   under WCAG AA's 4.5:1 for text this size. */
.format-option-description {
    grid-column: 2;
}

.format-option-description,
.format-status {
    font-size: 1.2rem;
    color: var(--arches-search-sec-btn-text);
}

.export-actions {
    display: flex;
    gap: 0.8rem;
}

.export-actions .export-btn.p-button {
    border-radius: 0.2rem;
    font-size: 1.2rem;
}
</style>
