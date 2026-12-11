<script setup lang="ts">
import { computed, inject, ref, watch } from "vue";
import dayjs from "dayjs";
import { isEqual } from "es-toolkit";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import DatePicker from "openvue/datepicker";
import InputNumber from "openvue/inputnumber";
import InputText from "openvue/inputtext";
import Message from "openvue/message";
import Skeleton from "openvue/skeleton";

import EDTFHelpDrawer from "@/arches_vue_components/widgets/EDTFWidget/components/EDTFWidgetEditor/components/EDTFHelpDrawer.vue";
import SidePanelHeader from "@/arches_search/SimpleSearch/components/SidePanelHeader.vue";
import NodeSelection from "@/arches_search/SimpleSearch/components/TimeFilter/components/NodeSelection.vue";
import TimeSlider from "@/arches_search/SimpleSearch/components/TimeFilter/components/TimeSlider.vue";
import OperatorSelect from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/ClauseBuilder/components/OperatorSelect.vue";
import {
    addDays,
    clamp,
    countDaysBetween,
    endOfYear,
    normalizeRange,
    parseSortableDate,
    parseStoredDate,
    startOfYear,
    toLocalISODateString,
} from "@/arches_search/SimpleSearch/components/TimeFilter/date-utils.ts";
import {
    OPERATOR_BETWEEN,
    buildTimeFilterClause,
} from "@/arches_search/SimpleSearch/components/TimeFilter/time-filter-clauses.ts";
import {
    getDateBoundsForGraphId,
    getNodesForGraphId,
} from "@/arches_search/AdvancedSearch/api.ts";
import { ClauseSubjectTypeToken } from "@/arches_search/AdvancedSearch/types.ts";

import { HISTORICAL_CUTOFF_YEAR } from "@/arches_search/SimpleSearch/components/TimeFilter/constants.ts";

import type { Ref } from "vue";
import type { TimeFilterNodeSummary } from "@/arches_search/SimpleSearch/components/TimeFilter/types.ts";
import type {
    AdvancedSearchFacet,
    LiteralClause,
} from "@/arches_search/AdvancedSearch/types.ts";

const UPDATE_MODEL_VALUE_EVENT = "update:modelValue" as const;
const REMOVE_EVENT = "remove" as const;
const CLOSE_EVENT = "close" as const;
// The format the Advanced Search time panel shows dates in.
const PICKER_DATE_FORMAT = "yy-mm-dd";
const DATE_DATATYPES = ["date", "edtf"] as const;
const EDTF_DATATYPE = "edtf";
const DATE_DATATYPE = "date";
const RANGE_VALUE_COUNT = 2;
// Shown under the inputs of an EDTF field as a reminder of the syntax, as in
// the Advanced Search time panel.
const EDTF_EXAMPLES = ["1940", "1940-08", "1940?", "1940/1945"];

const { graphSlug, graphId, graphLabel, modelValue } = defineProps<{
    graphSlug: string | null;
    graphId: string | null;
    graphLabel: string | null;
    modelValue: LiteralClause[];
}>();

const emit = defineEmits<{
    (event: typeof UPDATE_MODEL_VALUE_EVENT, clauses: LiteralClause[]): void;
    (event: typeof REMOVE_EVENT): void;
    (event: typeof CLOSE_EVENT): void;
}>();

// Provided by Simple Search, as Advanced Search provides it to its panel.
const datatypesToAdvancedSearchFacets = inject<
    Ref<Record<string, AdvancedSearchFacet[]>>
>("datatypesToAdvancedSearchFacets", ref({}));

const { $gettext } = useGettext();

const selectedRange = ref<[Date, Date]>([new Date(), new Date()]);
const selectedNodeAliases = ref<string[]>(nodeAliasesFromClauses(modelValue));
const graphNodes = ref<TimeFilterNodeSummary[]>([]);
const isLoadingNodes = ref(false);
const isLoadingBounds = ref(false);
const noBoundsData = ref(false);
const hasGraphDateData = ref(true);
const isUserInitiated = ref(modelValue.length > 0);
const selectedOperator = ref<string>(
    modelValue[0]?.operator ?? OPERATOR_BETWEEN,
);
const sliderBounds = ref<[Date, Date]>([new Date(), new Date()]);
// What was typed into each EDTF input ("1940?"), sent as typed. Null where the
// date comes from the slider or the range, which is sent as an ISO date.
const edtfTexts = ref<[string | null, string | null]>([null, null]);
const shouldShowEdtfHelp = ref(false);

const isLoading = computed<boolean>(
    () => isLoadingNodes.value || isLoadingBounds.value,
);

const sliderValue = computed<[number, number]>(() => {
    const startDate = sliderBounds.value[0];
    const totalDays = countDaysBetween(startDate, sliderBounds.value[1]);
    return [
        clamp(
            countDaysBetween(startDate, selectedRange.value[0]),
            0,
            totalDays,
        ),
        clamp(
            countDaysBetween(startDate, selectedRange.value[1]),
            0,
            totalDays,
        ),
    ];
});

const isSingleDay = computed<boolean>(() =>
    dayjs(sliderBounds.value[0]).isSame(sliderBounds.value[1], "day"),
);

// The slider's handles may be dragged past each other; dates read in order.
const sortedRange = computed<[Date, Date]>(() =>
    normalizeRange(selectedRange.value[0], selectedRange.value[1]),
);

const fromYear = computed<number>(() => sortedRange.value[0].getFullYear());
const toYear = computed<number>(() => sortedRange.value[1].getFullYear());
const isHistoricalFrom = computed<boolean>(
    () => fromYear.value < HISTORICAL_CUTOFF_YEAR,
);
const isHistoricalTo = computed<boolean>(
    () => toYear.value < HISTORICAL_CUTOFF_YEAR,
);

// The nodes the filter searches: the ones picked, or every date node.
const targetNodes = computed<TimeFilterNodeSummary[]>(() => {
    if (selectedNodeAliases.value.length > 0) {
        const selectedAliasSet = new Set(selectedNodeAliases.value);
        return graphNodes.value.filter((node) =>
            selectedAliasSet.has(node.alias),
        );
    }
    return graphNodes.value.filter((node) =>
        (DATE_DATATYPES as readonly string[]).includes(node.datatype),
    );
});

// EDTF text inputs only when every searched node is EDTF: a plain date node
// cannot match an EDTF value such as "1940?".
const isEdtf = computed<boolean>(
    () =>
        targetNodes.value.length > 0 &&
        targetNodes.value.every((node) => node.datatype === EDTF_DATATYPE),
);

const edtfInputValues = computed<[string, string]>(() => [
    edtfTexts.value[0] ?? toLocalISODateString(sortedRange.value[0]),
    edtfTexts.value[1] ?? toLocalISODateString(sortedRange.value[1]),
]);

const clauseDatatype = computed<string>(() =>
    isEdtf.value ? EDTF_DATATYPE : DATE_DATATYPE,
);

// Each operator once: the EDTF set lists some twice.
const operatorOptions = computed<AdvancedSearchFacet[]>(() => {
    const facets =
        datatypesToAdvancedSearchFacets.value[clauseDatatype.value] ?? [];
    return facets.filter(
        (facet, facetIndex) =>
            facets.findIndex(
                (candidate) => candidate.operator === facet.operator,
            ) === facetIndex,
    );
});

// An operator the current nodes do not offer (an EDTF-only one after picking
// a plain date node) falls back to the range.
const effectiveOperator = computed<string>(() => {
    const isOffered = operatorOptions.value.some(
        (facet) => facet.operator === selectedOperator.value,
    );
    return isOffered ? selectedOperator.value : OPERATOR_BETWEEN;
});

const valueCount = computed<number>(
    () =>
        operatorOptions.value.find(
            (facet) => facet.operator === effectiveOperator.value,
        )?.arity ?? RANGE_VALUE_COUNT,
);

const isRange = computed<boolean>(() => valueCount.value === RANGE_VALUE_COUNT);

// Names the searched fields in the operator's explanation, which reads
// "Records whose %{field} falls ...": with no node picked, "date".
const fieldLabel = computed<string>(() => {
    if (selectedNodeAliases.value.length === 0) {
        return $gettext("date");
    }
    return targetNodes.value
        .map((node) => node.card_x_node_x_widget_label || node.name)
        .join(" / ");
});

const noBoundsDataMessage = computed<string>(() => {
    if (hasGraphDateData.value) {
        return $gettext(
            "No date data found for the selected nodes. Try changing your node selection.",
        );
    }
    return $gettext("This resource type has no date data.");
});

// Only the user's own edits are emitted. Echoing a change that arrived through
// modelValue back out would re-create a filter the parent had just cleared.
// Clauses the current selection already builds, such as those edits coming
// back, have nothing to restore.
watch(
    () => modelValue,
    (clauses) => {
        if (isEqual(clauses, buildClauses())) {
            return;
        }
        isUserInitiated.value = clauses.length > 0;

        const restoredNodeAliases = nodeAliasesFromClauses(clauses);
        if (!isEqual(restoredNodeAliases, selectedNodeAliases.value)) {
            selectedNodeAliases.value = restoredNodeAliases;
        }

        const [boundsStart, boundsEnd] = sliderBounds.value;
        const firstClause = clauses[0];
        selectedOperator.value = firstClause?.operator ?? OPERATOR_BETWEEN;

        let from: Date;
        let to: Date;

        edtfTexts.value = [
            edtfTextFromOperand(firstClause?.operands[0]?.value),
            edtfTextFromOperand(firstClause?.operands[1]?.value),
        ];

        if (firstClause) {
            from =
                parseStoredDate(firstClause.operands[0]?.value) ?? boundsStart;
            to = parseStoredDate(firstClause.operands[1]?.value) ?? from;
        } else {
            from = boundsStart;
            to = boundsEnd;
        }
        const [nextFrom, nextTo] = normalizeRange(from, to);

        const unchanged =
            dayjs(nextFrom).isSame(selectedRange.value[0], "day") &&
            dayjs(nextTo).isSame(selectedRange.value[1], "day");
        if (unchanged) return;

        selectedRange.value = [nextFrom, nextTo];
    },
    { immediate: true },
);

watch(
    () => graphId,
    async (incomingGraphId, previousGraphId) => {
        if (previousGraphId) {
            selectedNodeAliases.value = [];
            edtfTexts.value = [null, null];
            isUserInitiated.value = false;
        }

        if (!incomingGraphId) {
            graphNodes.value = [];
            isLoadingNodes.value = false;
            isLoadingBounds.value = false;
            noBoundsData.value = false;
            return;
        }

        hasGraphDateData.value = true;
        isLoadingNodes.value = true;
        isLoadingBounds.value = true;

        const [nodesResult] = await Promise.allSettled([
            getNodesForGraphId(incomingGraphId),
            loadBoundsForAliases(
                incomingGraphId,
                selectedNodeAliases.value,
                Boolean(previousGraphId) || modelValue.length === 0,
            ),
        ]);

        isLoadingNodes.value = false;
        if (nodesResult.status === "fulfilled") {
            graphNodes.value = Object.values(
                nodesResult.value,
            ) as TimeFilterNodeSummary[];
        } else {
            graphNodes.value = [];
        }
    },
    { immediate: true },
);

async function loadBoundsForAliases(
    id: string,
    aliases: string[],
    resetRange: boolean,
): Promise<void> {
    isLoadingBounds.value = true;
    noBoundsData.value = false;
    try {
        const bounds = await getDateBoundsForGraphId(id, aliases);

        if (bounds.min_value === null || bounds.max_value === null) {
            noBoundsData.value = true;
            if (aliases.length === 0) hasGraphDateData.value = false;
            return;
        }

        const minDate = parseSortableDate(bounds.min_value);
        const maxDate = parseSortableDate(bounds.max_value);
        sliderBounds.value = [minDate, maxDate];
        if (resetRange) selectedRange.value = [minDate, maxDate];
    } finally {
        isLoadingBounds.value = false;
    }
}

function buildClauses(): LiteralClause[] {
    if (!graphSlug || !isUserInitiated.value) return [];

    const [rangeStart, rangeEnd] = normalizeRange(
        selectedRange.value[0],
        selectedRange.value[1],
    );
    let from = toLocalISODateString(rangeStart);
    let to = toLocalISODateString(rangeEnd);
    if (isEdtf.value) {
        from = edtfTexts.value[0] ?? from;
        to = edtfTexts.value[1] ?? to;
    }
    const operator = effectiveOperator.value;
    const values = [from, to].slice(0, valueCount.value);
    const nodeAliases = selectedNodeAliases.value;

    if (nodeAliases.length === 0) {
        return [buildTimeFilterClause(graphSlug, null, values, operator)];
    }
    return nodeAliases.map((alias) =>
        buildTimeFilterClause(graphSlug, alias, values, operator),
    );
}

function nodeAliasesFromClauses(clauses: LiteralClause[]): string[] {
    return clauses
        .filter((clause) => clause.subject.type === ClauseSubjectTypeToken.NODE)
        .map((clause) => clause.subject.node_alias);
}

// Only text that is not a plain ISO date needs keeping as typed; a plain date
// is the same value the range already holds.
function edtfTextFromOperand(value: unknown): string | null {
    if (typeof value !== "string" || !value) {
        return null;
    }
    const parsedDate = parseStoredDate(value);
    if (parsedDate && toLocalISODateString(parsedDate) === value) {
        return null;
    }
    return value;
}

function emitClauses(): void {
    emit(UPDATE_MODEL_VALUE_EVENT, buildClauses());
}

// A single-date operator reads only the first date, so a later date moves the
// end of the range with it rather than swapping into its place.
function setRangeStart(startDate: Date): void {
    if (isRange.value) {
        selectedRange.value = normalizeRange(startDate, sortedRange.value[1]);
        return;
    }
    const endDate = dayjs(startDate).isAfter(sortedRange.value[1])
        ? startDate
        : sortedRange.value[1];
    selectedRange.value = normalizeRange(startDate, endDate);
}

function onOperatorChange(nextOperator: string | null): void {
    if (!nextOperator || nextOperator === effectiveOperator.value) {
        return;
    }
    isUserInitiated.value = true;
    selectedOperator.value = nextOperator;
    emitClauses();
}

function onDateFromChange(value: unknown): void {
    if (!(value instanceof Date)) return;
    isUserInitiated.value = true;
    setRangeStart(value);
    emitClauses();
}

function onDateToChange(value: unknown): void {
    if (!(value instanceof Date)) return;
    isUserInitiated.value = true;
    selectedRange.value = normalizeRange(sortedRange.value[0], value);
    emitClauses();
}

function onYearFromChange(year: number | null): void {
    if (year === null) return;
    isUserInitiated.value = true;
    setRangeStart(startOfYear(year));
    emitClauses();
}

function onYearToChange(year: number | null): void {
    if (year === null) return;
    isUserInitiated.value = true;
    selectedRange.value = normalizeRange(sortedRange.value[0], endOfYear(year));
    emitClauses();
}

// Committed on change (blur or Enter), not on each keystroke, so a half-typed
// value such as "19" does not run a search.
function onEdtfChange(rangeIndex: 0 | 1, event: Event): void {
    const text = (event.target as HTMLInputElement).value.trim();
    if (!text) {
        return;
    }
    isUserInitiated.value = true;
    const nextTexts: [string | null, string | null] = [...edtfTexts.value];
    nextTexts[rangeIndex] = edtfTextFromOperand(text);
    edtfTexts.value = nextTexts;

    // Text a date parser understands also moves the slider.
    const parsedDate = parseStoredDate(text);
    if (parsedDate && rangeIndex === 0) {
        setRangeStart(parsedDate);
    } else if (parsedDate) {
        selectedRange.value = normalizeRange(sortedRange.value[0], parsedDate);
    }
    emitClauses();
}

function onSliderUpdate(offsets: [number, number]): void {
    isUserInitiated.value = true;
    edtfTexts.value = [null, null];
    selectedRange.value = [
        addDays(sliderBounds.value[0], offsets[0]),
        addDays(sliderBounds.value[0], offsets[1]),
    ];
    emitClauses();
}

async function onNodeSelectionUpdate(aliases: string[]): Promise<void> {
    isUserInitiated.value = true;
    edtfTexts.value = [null, null];
    selectedNodeAliases.value = aliases;
    if (graphId) await loadBoundsForAliases(graphId, aliases, true);
    emitClauses();
}
</script>

<template>
    <div class="time-filter">
        <SidePanelHeader
            icon="pi pi-clock"
            :title="$gettext('Time Filter')"
            @close="emit(CLOSE_EVENT)"
        />

        <div class="time-filter-body">
            <Transition name="loading-skeleton">
                <Skeleton
                    v-if="isLoading"
                    style="height: 100%"
                />
            </Transition>

            <template v-if="!isLoading">
                <section
                    v-if="graphId && hasGraphDateData"
                    class="time-filter-section"
                >
                    <NodeSelection
                        :key="graphId"
                        :model-value="selectedNodeAliases"
                        :graph-label="graphLabel"
                        :nodes="graphNodes"
                        :loading="isLoadingNodes"
                        @update:model-value="onNodeSelectionUpdate"
                    />
                </section>

                <Message
                    v-if="noBoundsData"
                    severity="warn"
                    class="time-filter-no-data-message"
                    :closable="false"
                >
                    {{ noBoundsDataMessage }}
                </Message>

                <section
                    v-else
                    class="time-filter-section"
                >
                    <h4 class="time-filter-section-heading">
                        {{ $gettext("Time Span") }}
                    </h4>
                    <div class="time-filter-section-body">
                        <div
                            v-if="operatorOptions.length > 0"
                            class="time-filter-field"
                        >
                            <span
                                class="time-filter-field-label"
                                aria-hidden="true"
                            >
                                {{ $gettext("Match dates that") }}
                            </span>
                            <OperatorSelect
                                class="time-filter-operator"
                                :model-value="effectiveOperator"
                                :options="operatorOptions"
                                :disabled="false"
                                :datatype="clauseDatatype"
                                :field-label="fieldLabel"
                                :values-text="edtfInputValues[0]"
                                :second-value-text="edtfInputValues[1]"
                                :accessible-label="$gettext('Match dates that')"
                                @update:model-value="onOperatorChange"
                            />
                        </div>
                        <TimeSlider
                            v-if="isRange"
                            class="time-filter-slider"
                            :model-value="sliderValue"
                            :bounds="sliderBounds"
                            :disabled="isSingleDay"
                            :show-handle-labels="false"
                            :year-only-bounds="true"
                            @update:model-value="onSliderUpdate"
                        />
                        <!-- Reads as one sentence, "From [start] to [end]",
                             like the Advanced Search time panel. -->
                        <div
                            v-if="valueCount > 0"
                            class="time-filter-values"
                        >
                            <span class="time-filter-value-label">
                                {{
                                    isRange
                                        ? $gettext("From")
                                        : $gettext("Date")
                                }}
                            </span>
                            <InputText
                                v-if="isEdtf"
                                class="time-filter-value-input"
                                type="text"
                                :model-value="edtfInputValues[0]"
                                :aria-label="$gettext('From date')"
                                @change="onEdtfChange(0, $event)"
                            />
                            <InputNumber
                                v-else-if="isHistoricalFrom"
                                class="time-filter-value-input"
                                :model-value="fromYear"
                                :placeholder="$gettext('Year')"
                                :use-grouping="false"
                                :disabled="isSingleDay"
                                :aria-label="$gettext('From year')"
                                @update:model-value="onYearFromChange"
                            />
                            <DatePicker
                                v-else
                                class="time-filter-value-input"
                                icon-display="input"
                                panel-class="time-filter-calendar-panel"
                                :date-format="PICKER_DATE_FORMAT"
                                :model-value="sortedRange[0]"
                                :show-icon="true"
                                :disabled="isSingleDay"
                                :aria-label="$gettext('From date')"
                                @update:model-value="onDateFromChange"
                            />

                            <template v-if="isRange">
                                <span
                                    class="time-filter-value-label time-filter-value-joiner"
                                >
                                    {{ $gettext("to") }}
                                </span>
                                <InputText
                                    v-if="isEdtf"
                                    class="time-filter-value-input"
                                    type="text"
                                    :model-value="edtfInputValues[1]"
                                    :aria-label="$gettext('To date')"
                                    @change="onEdtfChange(1, $event)"
                                />
                                <InputNumber
                                    v-else-if="isHistoricalTo"
                                    class="time-filter-value-input"
                                    :model-value="toYear"
                                    :placeholder="$gettext('Year')"
                                    :use-grouping="false"
                                    :disabled="isSingleDay"
                                    :aria-label="$gettext('To year')"
                                    @update:model-value="onYearToChange"
                                />
                                <DatePicker
                                    v-else
                                    class="time-filter-value-input"
                                    icon-display="input"
                                    panel-class="time-filter-calendar-panel"
                                    :date-format="PICKER_DATE_FORMAT"
                                    :model-value="sortedRange[1]"
                                    :show-icon="true"
                                    :disabled="isSingleDay"
                                    :aria-label="$gettext('To date')"
                                    @update:model-value="onDateToChange"
                                />
                            </template>
                            <Button
                                v-if="isEdtf && valueCount > 0"
                                class="time-filter-edtf-help-button"
                                variant="text"
                                size="small"
                                :label="$gettext('EDTF Formatting')"
                                @click="shouldShowEdtfHelp = true"
                            />
                        </div>
                        <p
                            v-if="isEdtf && valueCount > 0"
                            class="time-filter-edtf-examples"
                        >
                            <span>{{ $gettext("EDTF formats:") }}</span>
                            <code
                                v-for="example in EDTF_EXAMPLES"
                                :key="example"
                            >
                                {{ example }}
                            </code>
                        </p>
                        <EDTFHelpDrawer
                            v-model:should-show-help-drawer="shouldShowEdtfHelp"
                        />
                    </div>
                </section>
            </template>
        </div>
    </div>
</template>

<style scoped>
.time-filter {
    display: flex;
    flex-direction: column;
    background-color: var(--arches-search-card-bg);
    font-size: 1rem;
    line-height: 1.45;
    height: 100%;
}

.time-filter .time-filter-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1.25rem;
    min-block-size: 0;
    padding: 2rem;
    overflow-y: auto;
}

.time-filter-section {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1rem;
}

.time-filter-section-heading {
    margin: 0;
    padding-block-end: 0.5rem;
    border-block-end: 0.125rem solid var(--p-content-border-color);
    font-weight: 600;
    font-size: 1.25rem;
    color: var(--p-text-color);
}

.time-filter-section-body {
    display: flex;
    flex-direction: column;
    gap: 1rem;
}

.time-filter .time-filter-field {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
}

.time-filter .time-filter-field-label {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 600;
}

.time-filter .time-filter-operator {
    inline-size: 22rem;
    max-inline-size: 100%;
    border-radius: 0.2rem;
}

/* The chosen operator's own label carries a size, so it is set directly. */
.time-filter .time-filter-operator :deep(.p-select-label) {
    font-size: 1.2rem;
}

/* Extra room above and below the slider, as in the Advanced Search panel. */
.time-filter .time-filter-slider {
    padding-block: 1.2rem;
}

.time-filter .time-filter-slider :deep(.time-slider-bound) {
    font-size: 1.2rem;
}

.time-filter .time-filter-values {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.8rem 1rem;
    font-size: 1.2rem;
}

.time-filter .time-filter-value-label {
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    font-weight: 600;
}

.time-filter .time-filter-value-joiner {
    font-weight: 400;
}

/* Inputs sized for a date, not the panel. An EDTF box is itself the
   .p-inputtext; the calendar and year inputs wrap one. */
.time-filter .time-filter-value-input.p-inputtext,
.time-filter .time-filter-value-input :deep(.p-inputtext) {
    flex: none;
    inline-size: 12rem;
    font-size: 1.2rem;
    border-radius: 0.2rem;
}

/* The calendar pop-up is rendered outside this component, so it is reached
   by its panel class. */
/* As Arches core's EDTF widget button, at the panel's label size. */
.time-filter .time-filter-edtf-help-button {
    padding-block: 0.75rem;
    padding-inline: 1rem;
    font-size: 1.2rem;
}

.time-filter .time-filter-edtf-examples {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.4rem 0.8rem;
    margin: 0;
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
}

.time-filter .time-filter-edtf-examples code {
    padding: 0 0.4rem;
    border-radius: 0.2rem;
    background: var(--p-content-hover-background);
    color: var(--p-text-color);
    font-size: 1.2rem;
}

:global(.p-datepicker-panel.time-filter-calendar-panel) {
    border-radius: 0.2rem;
}

.time-filter-no-data-message {
    margin: 0;
    color: var(--arches-search-warn-message-text);
}

.loading-skeleton-enter-active {
    transition: opacity 150ms ease;
    transition-delay: 200ms;
}

.loading-skeleton-enter-from {
    opacity: 0;
}
</style>
