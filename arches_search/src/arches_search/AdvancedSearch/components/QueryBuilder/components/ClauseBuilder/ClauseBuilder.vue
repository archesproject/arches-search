<script setup lang="ts">
import { computed, inject, ref, toRef } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import InputText from "openvue/inputtext";
import Select from "openvue/select";

import PathBuilder from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/PathBuilder.vue";
import ClauseOperandBuilder from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/ClauseBuilder/components/ClauseOperandBuilder.vue";
import OperatorSelect from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/ClauseBuilder/components/OperatorSelect.vue";

import { useClauseSubjectNode } from "@/arches_search/AdvancedSearch/composables/useClauseSubjectNode.ts";
import { useQueryBuilder } from "@/arches_search/AdvancedSearch/composables/useQueryBuilder.ts";
import {
    operatorDisplayLabel,
    REFERENCES_ANY,
} from "@/arches_search/AdvancedSearch/utils/operator-explanations.ts";
import {
    getClauseDatatype,
    getClauseOperandComponent,
    isClauseComplete,
} from "@/arches_search/AdvancedSearch/utils/query-builder.ts";
import {
    ClauseSubjectTypeToken,
    OPERAND_TYPE_LITERAL,
    QUANTIFIER_ALL,
    QUANTIFIER_ANY,
    QUANTIFIER_NONE,
} from "@/arches_search/AdvancedSearch/types.ts";

import type { Ref } from "vue";
import type {
    AdvancedSearchFacet,
    AdvancedSearchOperandComponent,
    LiteralClause,
    LiteralOperand,
    PathSelection,
} from "@/arches_search/AdvancedSearch/types.ts";

const UPDATE_MODEL_VALUE_EVENT = "update:modelValue" as const;
const OPEN_PANEL_EVENT = "open-panel" as const;
// The most useful operator when a field is first picked, in order of
// preference: "is like" for text-like datatypes (string,
// non-localized-string, url), "references any" for reference, concept,
// concept-list and related-resource fields, "intersects with" for geometry.
const DEFAULT_TEXT_OPERATOR = "LIKE";
const DEFAULT_GEOMETRY_OPERATOR = "GEO_INTERSECTS";
const DEFAULT_OPERATORS = [
    DEFAULT_TEXT_OPERATOR,
    REFERENCES_ANY,
    DEFAULT_GEOMETRY_OPERATOR,
];

const { modelValue, operandComponent, isEditingInPanel } = defineProps<{
    modelValue: LiteralClause;
    operandComponent: AdvancedSearchOperandComponent | null;
    isEditingInPanel: boolean;
}>();

const emit = defineEmits<{
    (
        event: typeof UPDATE_MODEL_VALUE_EVENT,
        updatedClause: LiteralClause,
    ): void;
    (event: typeof OPEN_PANEL_EVENT): void;
}>();

const datatypesToAdvancedSearchFacets = inject<
    Ref<Record<string, AdvancedSearchFacet[]>>
>("datatypesToAdvancedSearchFacets")!;

const { $gettext } = useGettext();
const queryBuilder = useQueryBuilder();
const { subjectGraph, subjectNode } = useClauseSubjectNode(
    toRef(() => modelValue.subject),
);

const shouldFocusFirstOperand = ref(false);

const clauseQuantifierOptions = computed<
    { label: string; value: LiteralClause["quantifier"] }[]
>(() => [
    { label: $gettext("any value"), value: QUANTIFIER_ANY },
    { label: $gettext("every value"), value: QUANTIFIER_ALL },
]);

const isNodeSubject = computed<boolean>(
    () => modelValue.subject.type === ClauseSubjectTypeToken.NODE,
);

// "Any" vs "every" only differs for fields that can hold several values.
const isQuantifierShown = computed<boolean>(
    () =>
        subjectNode.value?.nodegroup_has_cardinality_n === true &&
        modelValue.quantifier !== QUANTIFIER_NONE,
);

const selectedSubjectNode = computed<PathSelection | null>(() => {
    if (!isNodeSubject.value || !modelValue.subject.node_alias) {
        return null;
    }
    return {
        graph_slug: modelValue.subject.graph_slug,
        node_alias: modelValue.subject.node_alias,
    };
});

const clauseDatatype = computed<string | undefined>(() =>
    getClauseDatatype(modelValue, queryBuilder.lookups),
);

const availableOperatorOptions = computed<AdvancedSearchFacet[]>(() => {
    if (!clauseDatatype.value) {
        return [];
    }
    return datatypesToAdvancedSearchFacets.value[clauseDatatype.value] ?? [];
});

const selectedAdvancedSearchFacet = computed<AdvancedSearchFacet | null>(
    () =>
        availableOperatorOptions.value.find(
            (facet) => facet.operator === modelValue.operator,
        ) ?? null,
);

// Field name and current operand text for the operator explanations.
const subjectFieldLabel = computed<string>(
    () =>
        subjectNode.value?.card_x_node_x_widget_label ||
        subjectNode.value?.name ||
        "",
);

const operandValuesText = computed<string>(
    () => operandText(modelValue.operands[0]) ?? "",
);

const operandCount = computed<number>(
    () => selectedAdvancedSearchFacet.value?.arity ?? 0,
);

const isOperatorSetInPanel = computed<boolean>(
    () => operandComponent?.sets_operator === true,
);

const isPanelButtonShown = computed<boolean>(() => {
    if (!operandComponent) {
        return false;
    }
    return isOperatorSetInPanel.value || operandCount.value > 0;
});

const operandSummary = computed<string | null>(() => {
    const operandTexts = modelValue.operands
        .slice(0, operandCount.value)
        .map(operandText);
    if (operandTexts.some((text) => text === null)) {
        return null;
    }
    return operandTexts.join(" – ");
});

// Same words as the operator dropdown, e.g. "is before" rather than "<".
const selectedOperatorLabel = computed<string>(() => {
    if (!selectedAdvancedSearchFacet.value) {
        return "";
    }
    return operatorDisplayLabel(
        clauseDatatype.value,
        availableOperatorOptions.value,
        selectedAdvancedSearchFacet.value.operator,
        $gettext,
    );
});

const panelButtonLabel = computed<string>(() => {
    if (!isClauseComplete(modelValue, queryBuilder.lookups)) {
        return $gettext("Set in side panel");
    }
    if (isOperatorSetInPanel.value && selectedAdvancedSearchFacet.value) {
        if (!operandSummary.value) {
            return selectedOperatorLabel.value;
        }
        // Not HTML-escaped: Vue escapes the button text itself, and escaping
        // here would show an operator such as "<" as "&lt;".
        return $gettext(
            "%{operator} %{values}",
            {
                operator: selectedOperatorLabel.value,
                values: operandSummary.value,
            },
            true,
        );
    }
    return operandSummary.value || $gettext("Edit in side panel");
});

function operandText(operand: LiteralOperand | undefined): string | null {
    if (!operand) {
        return null;
    }
    if (operand.display_value) {
        return operand.display_value;
    }
    if (
        typeof operand.value === "string" ||
        typeof operand.value === "number"
    ) {
        return String(operand.value);
    }
    return null;
}

function patchClause(partialClause: Partial<LiteralClause>): void {
    emit(UPDATE_MODEL_VALUE_EVENT, { ...modelValue, ...partialClause });
}

function handleSubjectUpdate(updatedSubject: PathSelection | null): void {
    // A new field starts from "any value"; "every value" chosen for the
    // previous field would otherwise carry over, possibly hidden.
    const nextQuantifier =
        modelValue.quantifier === QUANTIFIER_ALL
            ? QUANTIFIER_ANY
            : modelValue.quantifier;
    const nextClause: LiteralClause = {
        ...modelValue,
        quantifier: nextQuantifier,
        subject: {
            type: ClauseSubjectTypeToken.NODE,
            graph_slug:
                updatedSubject?.graph_slug ?? modelValue.subject.graph_slug,
            node_alias: updatedSubject?.node_alias ?? "",
            search_models: [],
        },
        operator: null,
        operands: [],
    };
    nextClause.operator = defaultOperatorFor(nextClause);
    // Only the text box is focused; the term pickers open their own panels.
    shouldFocusFirstOperand.value =
        nextClause.operator === DEFAULT_TEXT_OPERATOR;
    emit(UPDATE_MODEL_VALUE_EVENT, nextClause);
    // A field whose value is set in the side panel opens that panel straight
    // away, as if its button were clicked; the button then shows its editing
    // state. That needs an operator: a default one (the map for geometry) or
    // one the panel chooses itself (the time filter for dates).
    const nextOperandComponent = getClauseOperandComponent(
        nextClause,
        queryBuilder.lookups,
    );
    if (
        nextOperandComponent &&
        (nextClause.operator !== null || nextOperandComponent.sets_operator)
    ) {
        emit(OPEN_PANEL_EVENT);
    }
}

function defaultOperatorFor(clause: LiteralClause): string | null {
    const datatype = getClauseDatatype(clause, queryBuilder.lookups);
    if (!datatype) {
        return null;
    }
    const facets = datatypesToAdvancedSearchFacets.value[datatype] ?? [];
    return (
        DEFAULT_OPERATORS.find((operator) =>
            facets.some((facet) => facet.operator === operator),
        ) ?? null
    );
}

function textOperandValue(parameterIndex: number): string {
    const operandValue = modelValue.operands[parameterIndex]?.value;
    if (typeof operandValue === "string") {
        return operandValue;
    }
    return "";
}

function handleTextOperandUpdate(
    parameterIndex: number,
    nextText: string | undefined,
): void {
    handleOperandUpdate(parameterIndex, {
        type: OPERAND_TYPE_LITERAL,
        value: nextText ?? "",
    });
}

function handleOperandUpdate(
    parameterIndex: number,
    updatedOperand: LiteralOperand,
): void {
    const updatedOperands = [...modelValue.operands];
    updatedOperands[parameterIndex] = updatedOperand;
    patchClause({ operands: updatedOperands });
}

function handleOperatorChange(nextOperator: string | null): void {
    if (nextOperator === modelValue.operator) {
        return;
    }
    shouldFocusFirstOperand.value = false;
    if (nextOperator === null) {
        patchClause({ operator: null, operands: [] });
        return;
    }
    const nextFacetArity =
        availableOperatorOptions.value.find(
            (facet) => facet.operator === nextOperator,
        )?.arity ?? 0;
    if (operandCount.value !== nextFacetArity) {
        patchClause({ operator: nextOperator, operands: [] });
        return;
    }
    patchClause({ operator: nextOperator });
}

function handleQuantifierChange(
    nextQuantifier: LiteralClause["quantifier"],
): void {
    if (modelValue.quantifier === nextQuantifier) {
        return;
    }
    patchClause({ quantifier: nextQuantifier });
}
</script>

<template>
    <div class="clause-builder">
        <PathBuilder
            v-if="isNodeSubject"
            :selected-node="selectedSubjectNode"
            :graph-slugs="[modelValue.subject.graph_slug]"
            @update:selected-node="handleSubjectUpdate"
        />
        <span
            v-else
            class="clause-builder-any-field"
        >
            {{ $gettext("Any field") }}
        </span>

        <Select
            v-if="isQuantifierShown"
            option-label="label"
            option-value="value"
            :model-value="modelValue.quantifier"
            :options="clauseQuantifierOptions"
            :aria-label="$gettext('Which values must match')"
            @update:model-value="handleQuantifierChange"
        >
            <template #header>
                <p class="clause-builder-dropdown-help">
                    {{
                        $gettext(
                            "This field can have more than one value. Choose whether at least one value or every value must match.",
                        )
                    }}
                </p>
            </template>
        </Select>

        <OperatorSelect
            v-if="!isOperatorSetInPanel"
            :model-value="modelValue.operator"
            :options="availableOperatorOptions"
            :disabled="availableOperatorOptions.length === 0"
            :field-label="subjectFieldLabel"
            :datatype="clauseDatatype"
            :values-text="operandValuesText"
            @update:model-value="handleOperatorChange"
        />

        <Button
            v-if="operandComponent && isPanelButtonShown"
            class="clause-builder-panel-button"
            size="small"
            severity="secondary"
            variant="outlined"
            :class="{ 'clause-builder-panel-button-editing': isEditingInPanel }"
            :icon="operandComponent.icon"
            :label="panelButtonLabel"
            @click="emit(OPEN_PANEL_EVENT)"
        />
        <template v-else-if="operandCount > 0">
            <div
                v-if="subjectNode && subjectGraph"
                class="clause-builder-operands"
            >
                <!-- Keyed by field as well as position: ClauseOperandBuilder
                     sets up its widget once, and the default operator stays
                     the same when the field changes, so without the field in
                     the key the old field's widget would be reused. -->
                <ClauseOperandBuilder
                    v-for="parameterIndex in operandCount"
                    :key="`${subjectGraph.slug}:${subjectNode.alias}:${parameterIndex}`"
                    :model-value="
                        modelValue.operands[parameterIndex - 1] ?? null
                    "
                    :subject-terminal-node="subjectNode"
                    :subject-terminal-graph="subjectGraph"
                    :should-autofocus="
                        shouldFocusFirstOperand && parameterIndex === 1
                    "
                    @update:model-value="
                        handleOperandUpdate(parameterIndex - 1, $event)
                    "
                />
            </div>
            <div
                v-else-if="!isNodeSubject"
                class="clause-builder-operands"
            >
                <InputText
                    v-for="parameterIndex in operandCount"
                    :key="parameterIndex"
                    class="clause-builder-text"
                    :model-value="textOperandValue(parameterIndex - 1)"
                    :placeholder="$gettext('Search text')"
                    :aria-label="$gettext('Search text')"
                    @update:model-value="
                        handleTextOperandUpdate(parameterIndex - 1, $event)
                    "
                />
            </div>
        </template>
    </div>
</template>

<style scoped>
.clause-builder {
    display: contents;
    font-size: 1.2rem;
}

.clause-builder .clause-builder-any-field {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 600;
}

.clause-builder .clause-builder-panel-button {
    border-style: dashed;
    font-size: 1.2rem;
}

.clause-builder
    .clause-builder-panel-button.clause-builder-panel-button-editing {
    border-style: solid;
    border-color: var(--p-primary-color);
    background: var(--arches-search-primary-muted-bg);
    color: var(--p-primary-color);
    font-weight: 600;
}

/* Rendered in the Select's overlay, which is teleported out of
   .clause-builder, so it cannot be nested under the root class. */
.clause-builder-dropdown-help {
    max-inline-size: 26rem;
    margin: 0;
    padding: 0.8rem 1.2rem;
    border-block-end: 0.1rem solid var(--p-content-border-color);
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    line-height: 1.4;
}

.clause-builder .clause-builder-text {
    flex: 1;
    min-inline-size: 12rem;
    font-size: 1.2rem;
}

.clause-builder .clause-builder-operands {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem;
    min-inline-size: 12rem;
}
</style>
