<script setup lang="ts">
import {
    onBeforeUnmount,
    onMounted,
    ref,
    useTemplateRef,
    watchEffect,
} from "vue";

import GenericWidget from "@/arches_vue_components/generics/GenericWidget/GenericWidget.vue";

import {
    isLabelList,
    referenceValuesForLabels,
} from "@/arches_search/AdvancedSearch/utils/reference-labels.ts";

import { OPERAND_TYPE_LITERAL } from "@/arches_search/AdvancedSearch/types.ts";

import type { AliasedNodeData } from "@/arches_vue_components/types.ts";
import type { LanguageValue } from "@/arches_vue_components/datatypes/string/types.ts";
import type {
    GraphModel,
    LiteralOperand,
    Node,
} from "@/arches_search/AdvancedSearch/types.ts";

const DATATYPE_REFERENCE = "reference";
const UPDATE_MODEL_VALUE = "update:modelValue" as const;
const FOCUSABLE_FIELD_SELECTOR =
    "input:not([type='hidden']):not([disabled]), textarea:not([disabled])";
const HIDDEN_ACCESSIBLE_CLASS = ".p-hidden-accessible";
// The widget loads asynchronously; stop waiting for its input after this.
const AUTOFOCUS_TIMEOUT_MS = 5000;

const {
    modelValue,
    subjectTerminalNode,
    subjectTerminalGraph,
    shouldAutofocus = false,
} = defineProps<{
    modelValue: LiteralOperand | null;
    subjectTerminalNode: Node;
    subjectTerminalGraph: GraphModel;
    shouldAutofocus?: boolean;
}>();

const emit = defineEmits<{
    (event: typeof UPDATE_MODEL_VALUE, updatedOperand: LiteralOperand): void;
}>();

const editorElement = useTemplateRef<HTMLElement>("editor");

const initialValue = modelValue?.value ?? null;
const aliasedNodeData = ref<AliasedNodeData | undefined>(
    buildInitialAliasedNodeData(),
);
const selectedLanguageCode = ref<string>();
const referenceLabelLookup = labelsToLookUp();
const isLookingUpLabels = ref(referenceLabelLookup !== null);

watchEffect(async () => {
    if (!referenceLabelLookup) {
        return;
    }
    try {
        const nodeValue = await referenceValuesForLabels(
            subjectTerminalGraph.slug,
            subjectTerminalNode.alias,
            referenceLabelLookup.listId,
            referenceLabelLookup.labels,
        );
        aliasedNodeData.value = {
            node_value: nodeValue,
            display_value: referenceLabelLookup.labels.join(", "),
            details: [],
        };
    } catch (error) {
        console.error(error);
    } finally {
        isLookingUpLabels.value = false;
    }
});

let autofocusObserver: MutationObserver | null = null;
let autofocusTimeoutId: ReturnType<typeof setTimeout> | null = null;

onMounted(() => {
    if (shouldAutofocus) {
        waitForFieldAndFocus();
    }
});

onBeforeUnmount(stopWaitingForField);

function waitForFieldAndFocus(): void {
    const editor = editorElement.value;
    if (!editor || focusFirstField(editor)) {
        return;
    }
    autofocusObserver = new MutationObserver(() => {
        if (focusFirstField(editor)) {
            stopWaitingForField();
        }
    });
    autofocusObserver.observe(editor, { childList: true, subtree: true });
    autofocusTimeoutId = setTimeout(stopWaitingForField, AUTOFOCUS_TIMEOUT_MS);
}

function focusFirstField(editor: HTMLElement): boolean {
    const field = Array.from(
        editor.querySelectorAll<HTMLElement>(FOCUSABLE_FIELD_SELECTOR),
    ).find((candidate) => !candidate.closest(HIDDEN_ACCESSIBLE_CLASS));
    if (!field) {
        return false;
    }
    field.focus();
    return true;
}

function stopWaitingForField(): void {
    autofocusObserver?.disconnect();
    autofocusObserver = null;
    if (autofocusTimeoutId !== null) {
        clearTimeout(autofocusTimeoutId);
        autofocusTimeoutId = null;
    }
}

function labelsToLookUp(): { labels: string[]; listId: string } | null {
    const value = modelValue?.value;
    if (
        subjectTerminalNode.datatype !== DATATYPE_REFERENCE ||
        !isLabelList(value)
    ) {
        return null;
    }
    const listId = subjectTerminalNode.config.controlledList;
    if (typeof listId !== "string") {
        return null;
    }
    return { labels: value, listId };
}

function buildInitialAliasedNodeData(): AliasedNodeData | undefined {
    if (modelValue?.value == null) {
        return undefined;
    }
    return {
        node_value: modelValue.value,
        display_value: modelValue.display_value ?? "",
        details: [],
    };
}

function handleGenericWidgetUpdate(
    updatedAliasedNodeData: AliasedNodeData,
): void {
    aliasedNodeData.value = updatedAliasedNodeData;
    emit(UPDATE_MODEL_VALUE, buildOperand(updatedAliasedNodeData));
}

function handleSelectedLanguageUpdate(languageCode: string): void {
    const isLanguageSwitch = selectedLanguageCode.value !== undefined;
    selectedLanguageCode.value = languageCode;
    if (isLanguageSwitch && aliasedNodeData.value) {
        emit(UPDATE_MODEL_VALUE, buildOperand(aliasedNodeData.value));
    }
}

function buildOperand(currentAliasedNodeData: AliasedNodeData): LiteralOperand {
    if (selectedLanguageCode.value === undefined) {
        return {
            type: OPERAND_TYPE_LITERAL,
            value: currentAliasedNodeData.node_value,
            display_value: currentAliasedNodeData.display_value || undefined,
        };
    }
    const localizedValue = currentAliasedNodeData.node_value as Record<
        string,
        LanguageValue
    >;
    const selectedEntry = localizedValue[selectedLanguageCode.value];
    if (!selectedEntry) {
        return { type: OPERAND_TYPE_LITERAL, value: {} };
    }
    return {
        type: OPERAND_TYPE_LITERAL,
        value: { [selectedLanguageCode.value]: selectedEntry },
        display_value: selectedEntry.value || undefined,
    };
}
</script>

<template>
    <div class="clause-operand-builder">
        <div
            ref="editor"
            class="clause-operand-editor"
        >
            <GenericWidget
                v-if="!isLookingUpLabels"
                mode="edit"
                :graph-slug="subjectTerminalGraph.slug"
                :node-alias="subjectTerminalNode.alias"
                :should-show-label="false"
                :value="initialValue"
                :aliased-node-data="aliasedNodeData"
                @update:aliased-node-data="handleGenericWidgetUpdate"
                @update:selected-language="handleSelectedLanguageUpdate"
            />
        </div>
    </div>
</template>

<style scoped>
.clause-operand-builder {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.clause-operand-editor {
    flex: 1 1 auto;
}
</style>
