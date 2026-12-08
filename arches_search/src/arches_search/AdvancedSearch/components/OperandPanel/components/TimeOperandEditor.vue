<script setup lang="ts">
import { computed, inject, ref, toRef, watch } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import DatePicker from "openvue/datepicker";
import Message from "openvue/message";

import ClauseOperandBuilder from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/ClauseBuilder/components/ClauseOperandBuilder.vue";
import OperatorSelect from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/ClauseBuilder/components/OperatorSelect.vue";
import TimeSlider from "@/arches_search/SimpleSearch/components/TimeFilter/components/TimeSlider.vue";

import { getDateBoundsForGraphId } from "@/arches_search/AdvancedSearch/api.ts";
import { useClauseSubjectNode } from "@/arches_search/AdvancedSearch/composables/useClauseSubjectNode.ts";
import { useQueryBuilder } from "@/arches_search/AdvancedSearch/composables/useQueryBuilder.ts";
import { isDateRangeReversed } from "@/arches_search/AdvancedSearch/utils/date-range.ts";
import { getClauseDatatype } from "@/arches_search/AdvancedSearch/utils/query-builder.ts";
import {
    addDays,
    clamp,
    countDaysBetween,
    parseSortableDate,
    parseStoredDate,
    toLocalISODateString,
} from "@/arches_search/SimpleSearch/components/TimeFilter/date-utils.ts";
import {
    ClauseSubjectTypeToken,
    OPERAND_TYPE_LITERAL,
} from "@/arches_search/AdvancedSearch/types.ts";

import type { Ref } from "vue";
import type {
    AdvancedSearchFacet,
    LiteralClause,
    LiteralOperand,
} from "@/arches_search/AdvancedSearch/types.ts";

const UPDATE_CLAUSE_EVENT = "update:clause" as const;
const OPERATOR_BETWEEN = "BETWEEN";
const RANGE_VALUE_COUNT = 2;
const PICKER_DATE_FORMAT = "yy-mm-dd";
const EDTF_DATATYPE = "edtf";
// Shown under the inputs of an EDTF field as a reminder of the syntax.
const EDTF_EXAMPLES = ["1940", "1940-08", "194X", "1940?", "1940/1945"];

type DateBoundsResult = {
    sliderBounds: [Date, Date] | null;
    error: Error | null;
};

const { clause } = defineProps<{
    clause: LiteralClause;
}>();

const emit = defineEmits<{
    (event: typeof UPDATE_CLAUSE_EVENT, updatedClause: LiteralClause): void;
}>();

const datatypesToAdvancedSearchFacets = inject<
    Ref<Record<string, AdvancedSearchFacet[]>>
>("datatypesToAdvancedSearchFacets")!;

const { $gettext } = useGettext();
const queryBuilder = useQueryBuilder();
const { subjectGraph, subjectNode } = useClauseSubjectNode(
    toRef(() => clause.subject),
);

const boundsByKey = ref<Record<string, DateBoundsResult>>({});
// The node widgets read their value only when mounted, so a slider change
// remounts them to show the dates it set.
const widgetRevision = ref(0);
const sliderOffsets = ref<[number, number] | null>(null);

const isNodeSubject = computed<boolean>(
    () => clause.subject.type === ClauseSubjectTypeToken.NODE,
);

const boundsKey = computed<string | null>(() => {
    if (!subjectGraph.value) {
        return null;
    }
    return `${subjectGraph.value.graphid}:${clause.subject.node_alias}`;
});

const boundsResult = computed<DateBoundsResult | null>(() => {
    if (!boundsKey.value) {
        return null;
    }
    return boundsByKey.value[boundsKey.value] ?? null;
});

const sliderBounds = computed<[Date, Date] | null>(
    () => boundsResult.value?.sliderBounds ?? null,
);

const boundsError = computed<Error | null>(
    () => boundsResult.value?.error ?? null,
);

const clauseDatatype = computed<string | undefined>(() =>
    getClauseDatatype(clause, queryBuilder.lookups),
);

const isEdtf = computed<boolean>(() => clauseDatatype.value === EDTF_DATATYPE);

const fieldLabel = computed<string>(
    () =>
        subjectNode.value?.card_x_node_x_widget_label ||
        subjectNode.value?.name ||
        "",
);

const operatorOptions = computed<AdvancedSearchFacet[]>(() => {
    const datatype = clauseDatatype.value;
    if (!datatype) {
        return [];
    }
    const facets = datatypesToAdvancedSearchFacets.value[datatype] ?? [];
    return facets.filter(
        (facet, facetIndex) =>
            facets.findIndex(
                (candidate) => candidate.operator === facet.operator,
            ) === facetIndex,
    );
});

const selectedFacet = computed<AdvancedSearchFacet | null>(
    () =>
        operatorOptions.value.find(
            (facet) => facet.operator === clause.operator,
        ) ?? null,
);

const valueCount = computed<number>(() => selectedFacet.value?.arity ?? 0);

const isRange = computed<boolean>(() => valueCount.value === RANGE_VALUE_COUNT);

const isRangeReversed = computed<boolean>(
    () =>
        isRange.value &&
        isDateRangeReversed(operandValueText(0), operandValueText(1)),
);

// The range reads as one sentence: "From [start] to [end]".
const valueLabels = computed<string[]>(() => {
    if (isRange.value) {
        return [$gettext("From"), $gettext("to")];
    }
    return [$gettext("Date")];
});

watch(
    boundsKey,
    (key) => {
        if (key && subjectGraph.value) {
            void loadBounds(
                key,
                subjectGraph.value.graphid,
                clause.subject.node_alias,
            );
        }
    },
    { immediate: true },
);

watch(sliderBounds, () => {
    syncSlider(clause.operands);
});

watch(
    operatorOptions,
    (options) => {
        const hasBetween = options.some(
            (facet) => facet.operator === OPERATOR_BETWEEN,
        );
        if (!clause.operator && hasBetween) {
            emit(UPDATE_CLAUSE_EVENT, {
                ...clause,
                operator: OPERATOR_BETWEEN,
                operands: [],
            });
        }
    },
    { immediate: true },
);

async function loadBounds(
    key: string,
    graphId: string,
    nodeAlias: string,
): Promise<void> {
    let result: DateBoundsResult = { sliderBounds: null, error: null };
    try {
        const nodeAliases = nodeAlias ? [nodeAlias] : [];
        const bounds = await getDateBoundsForGraphId(graphId, nodeAliases);
        if (bounds.min_value !== null && bounds.max_value !== null) {
            result = {
                sliderBounds: [
                    parseSortableDate(bounds.min_value),
                    parseSortableDate(bounds.max_value),
                ],
                error: null,
            };
        }
    } catch (error) {
        result = { sliderBounds: null, error: error as Error };
    }
    boundsByKey.value = { ...boundsByKey.value, [key]: result };
}

function operandValueText(operandIndex: number): string {
    const operand = clause.operands[operandIndex];
    if (operand?.display_value) {
        return operand.display_value;
    }
    return typeof operand?.value === "string" ? operand.value : "";
}

function storedDate(operandIndex: number): Date | null {
    return parseStoredDate(clause.operands[operandIndex]?.value);
}

function offsetsForOperands(
    operands: LiteralOperand[],
    bounds: [Date, Date],
): [number, number] {
    const totalDays = countDaysBetween(bounds[0], bounds[1]);
    const startDate = parseStoredDate(operands[0]?.value) ?? bounds[0];
    const endDate = parseStoredDate(operands[1]?.value) ?? bounds[1];
    return [
        clamp(countDaysBetween(bounds[0], startDate), 0, totalDays),
        clamp(countDaysBetween(bounds[0], endDate), 0, totalDays),
    ];
}

function syncSlider(operands: LiteralOperand[]): void {
    if (sliderBounds.value) {
        sliderOffsets.value = offsetsForOperands(operands, sliderBounds.value);
    }
}

function literalOperand(value: string): LiteralOperand {
    return { type: OPERAND_TYPE_LITERAL, value };
}

function onOperatorChange(nextOperator: string | null): void {
    if (!nextOperator || nextOperator === clause.operator) {
        return;
    }
    const nextArity =
        operatorOptions.value.find((facet) => facet.operator === nextOperator)
            ?.arity ?? 0;
    let operands = clause.operands;
    if (nextArity !== valueCount.value) {
        operands = [];
    }
    syncSlider(operands);
    emit(UPDATE_CLAUSE_EVENT, { ...clause, operator: nextOperator, operands });
}

function onSliderUpdate(offsets: [number, number]): void {
    const bounds = sliderBounds.value;
    if (!bounds) {
        return;
    }
    sliderOffsets.value = offsets;
    const earlierDate = addDays(bounds[0], Math.min(...offsets));
    const laterDate = addDays(bounds[0], Math.max(...offsets));
    widgetRevision.value += 1;
    emit(UPDATE_CLAUSE_EVENT, {
        ...clause,
        operands: [
            literalOperand(toLocalISODateString(earlierDate)),
            literalOperand(toLocalISODateString(laterDate)),
        ],
    });
}

function onOperandUpdate(
    operandIndex: number,
    updatedOperand: LiteralOperand,
): void {
    const operands = [...clause.operands];
    operands[operandIndex] = updatedOperand;
    syncSlider(operands);
    emit(UPDATE_CLAUSE_EVENT, { ...clause, operands });
}

function onSwapDates(): void {
    const operands = [clause.operands[1], clause.operands[0]].filter(
        (operand): operand is LiteralOperand => !!operand,
    );
    syncSlider(operands);
    widgetRevision.value += 1;
    emit(UPDATE_CLAUSE_EVENT, { ...clause, operands });
}

function onDatePick(operandIndex: number, pickedValue: unknown): void {
    if (!(pickedValue instanceof Date)) {
        return;
    }
    onOperandUpdate(
        operandIndex,
        literalOperand(toLocalISODateString(pickedValue)),
    );
}
</script>

<template>
    <div class="time-operand-editor">
        <div class="time-operand-editor-content">
            <div class="time-operand-editor-field">
                <span
                    class="time-operand-editor-label"
                    aria-hidden="true"
                >
                    {{ $gettext("Match dates that") }}
                </span>
                <OperatorSelect
                    class="time-operand-editor-operator"
                    :model-value="clause.operator"
                    :options="operatorOptions"
                    :disabled="operatorOptions.length === 0"
                    :datatype="clauseDatatype"
                    :field-label="fieldLabel"
                    :values-text="operandValueText(0)"
                    :second-value-text="operandValueText(1)"
                    :accessible-label="$gettext('Match dates that')"
                    @update:model-value="onOperatorChange"
                />
            </div>

            <template v-if="valueCount > 0">
                <template v-if="isRange">
                    <Message
                        v-if="boundsError"
                        severity="error"
                        size="small"
                    >
                        {{ boundsError.message }}
                    </Message>
                    <TimeSlider
                        v-else-if="sliderBounds && sliderOffsets"
                        class="time-operand-editor-slider"
                        :model-value="sliderOffsets"
                        :bounds="sliderBounds"
                        :show-handle-labels="false"
                        :year-only-bounds="true"
                        @update:model-value="onSliderUpdate"
                    />
                    <span
                        v-else
                        class="time-operand-editor-hint"
                    >
                        {{
                            $gettext(
                                "There are no dates to show on a timeline yet. Enter them below.",
                            )
                        }}
                    </span>
                </template>

                <div class="time-operand-editor-values">
                    <template
                        v-for="(valueLabel, operandIndex) in valueLabels"
                        :key="`${operandIndex}-${widgetRevision}`"
                    >
                        <span
                            class="time-operand-editor-value-label"
                            :class="{
                                'time-operand-editor-value-joiner':
                                    operandIndex > 0,
                            }"
                        >
                            {{ valueLabel }}
                        </span>
                        <div class="time-operand-editor-value">
                            <ClauseOperandBuilder
                                v-if="subjectNode && subjectGraph"
                                :model-value="
                                    clause.operands[operandIndex] ?? null
                                "
                                :subject-terminal-node="subjectNode"
                                :subject-terminal-graph="subjectGraph"
                                @update:model-value="
                                    onOperandUpdate(operandIndex, $event)
                                "
                            />
                            <DatePicker
                                v-else-if="!isNodeSubject"
                                icon-display="input"
                                :model-value="storedDate(operandIndex)"
                                :show-icon="true"
                                :date-format="PICKER_DATE_FORMAT"
                                @update:model-value="
                                    onDatePick(operandIndex, $event)
                                "
                            />
                        </div>
                    </template>
                </div>

                <Message
                    v-if="isRangeReversed"
                    class="time-operand-editor-reversed"
                    severity="warn"
                    size="small"
                    :closable="false"
                >
                    <div class="time-operand-editor-reversed-content">
                        <span>
                            {{
                                $gettext(
                                    "The From date is after the To date, so this range is backwards.",
                                )
                            }}
                        </span>
                        <Button
                            size="small"
                            severity="secondary"
                            variant="outlined"
                            :label="$gettext('Swap dates')"
                            @click="onSwapDates"
                        />
                    </div>
                </Message>

                <p
                    v-if="isEdtf"
                    class="time-operand-editor-examples"
                >
                    <span>{{ $gettext("EDTF formats:") }}</span>
                    <code
                        v-for="example in EDTF_EXAMPLES"
                        :key="example"
                    >
                        {{ example }}
                    </code>
                </p>
            </template>
        </div>
    </div>
</template>

<style scoped>
.time-operand-editor {
    padding: 1.6rem 2rem;
    font-size: 1.2rem;
}

/* The dropdown and the date inputs have fixed widths, so only the slider
   spans the panel: the wider it is, the finer the dates it can pick across a
   long span of years. */
.time-operand-editor .time-operand-editor-content {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
}

/* Extra room above and below the slider sets it apart from the operator and
   the dates. */
.time-operand-editor .time-operand-editor-slider {
    padding-block: 1.2rem;
}

/* Larger limit labels here only; Simple Search keeps the slider's own size. */
.time-operand-editor .time-operand-editor-slider :deep(.time-slider-bound) {
    font-size: 1.2rem;
}

.time-operand-editor .time-operand-editor-field {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.time-operand-editor .time-operand-editor-label,
.time-operand-editor .time-operand-editor-value-label {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 600;
}

.time-operand-editor .time-operand-editor-operator {
    inline-size: 22rem;
    max-inline-size: 100%;
}

.time-operand-editor .time-operand-editor-hint {
    color: var(--p-text-muted-color);
}

.time-operand-editor .time-operand-editor-values {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem 1rem;
}

.time-operand-editor .time-operand-editor-value-joiner {
    font-weight: 400;
}

/* Inputs sized for a date, not the panel. */
.time-operand-editor .time-operand-editor-value :deep(.p-inputtext) {
    flex: none;
    inline-size: 12rem;
}

/* Arches core's EDTF widget puts an "EDTF Formatting" button (which opens its
   help drawer) beside every input; keep only the last one so the range shows
   it once. .custom-text-button is that widget's class. */
.time-operand-editor
    .time-operand-editor-value:not(:last-child)
    :deep(.custom-text-button) {
    display: none;
}

/* The core widget sets its button at 1.1rem; match the panel's labels. */
.time-operand-editor .time-operand-editor-value :deep(.custom-text-button) {
    font-size: 1.2rem;
}

/* Sized to its text, in the accessible warning colour used elsewhere. */
.time-operand-editor .time-operand-editor-reversed {
    align-self: flex-start;
    max-inline-size: 100%;
    color: var(--arches-search-warn-message-text);
}

.time-operand-editor .time-operand-editor-reversed :deep(.p-message-text) {
    font-size: 1.2rem;
}

.time-operand-editor .time-operand-editor-reversed-content {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem 1.2rem;
}

.time-operand-editor .time-operand-editor-reversed-content :deep(.p-button) {
    border-color: var(--arches-search-chip-border);
    border-radius: 0.2rem;
    background: var(--arches-search-card-bg);
    color: var(--arches-search-sec-btn-text);
    font-size: 1.2rem;
}

.time-operand-editor
    .time-operand-editor-reversed-content
    :deep(.p-button:not(:disabled):hover) {
    background: var(--arches-search-sec-btn-hover-bg);
    color: var(--p-text-color);
}

.time-operand-editor .time-operand-editor-examples {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.4rem 0.8rem;
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.time-operand-editor .time-operand-editor-examples code {
    padding: 0 0.4rem;
    border-radius: 0.2rem;
    background: var(--p-content-hover-background);
    color: var(--p-text-color);
    font-size: 1.2rem;
}
</style>
