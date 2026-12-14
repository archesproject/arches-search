<script setup lang="ts">
import dayjs from "dayjs";
import { computed } from "vue";

import Slider from "openvue/slider";

import { HISTORICAL_CUTOFF_YEAR } from "@/arches_search/SimpleSearch/components/TimeFilter/constants.ts";

const LABEL_OVERLAP_THRESHOLD = 25;

const {
    modelValue,
    bounds,
    showHandleLabels = true,
    yearOnlyBounds = false,
} = defineProps<{
    modelValue: [number, number];
    bounds: [Date, Date];
    disabled?: boolean;
    // Off where the chosen dates are already shown in inputs beside the slider.
    showHandleLabels?: boolean;
    // Label the slider's limits with years only ("2026", not "2026-11-30").
    yearOnlyBounds?: boolean;
}>();

const emit = defineEmits<{
    (event: "update:modelValue", value: [number, number]): void;
}>();

const totalDays = computed<number>(() => {
    const days = dayjs(bounds[1]).diff(bounds[0], "day");
    return Math.max(days, 0);
});

const handleStartDate = computed<Date>(() =>
    dayjs(bounds[0]).add(modelValue[0], "day").toDate(),
);

const handleEndDate = computed<Date>(() =>
    dayjs(bounds[0]).add(modelValue[1], "day").toDate(),
);

const boundsStartLabel = computed<string>(() => formatBound(bounds[0]));
const boundsEndLabel = computed<string>(() => formatBound(bounds[1]));
const handleStartLabel = computed<string>(() =>
    formatYear(handleStartDate.value),
);
const handleEndLabel = computed<string>(() => formatYear(handleEndDate.value));

const handleStartPercent = computed<number>(() => percentFor(modelValue[0], 0));
const handleEndPercent = computed<number>(() => percentFor(modelValue[1], 100));

const labelsOverlap = computed<boolean>(() => {
    const labelDistance = Math.abs(
        handleEndPercent.value - handleStartPercent.value,
    );

    return labelDistance < LABEL_OVERLAP_THRESHOLD;
});

const combinedLabelPercent = computed<number>(
    () => (handleStartPercent.value + handleEndPercent.value) / 2,
);

const combinedLabel = computed<string>(() => {
    const startLabel = formatYear(handleStartDate.value);
    const endLabel = formatYear(handleEndDate.value);

    if (dayjs(handleStartDate.value).isSame(handleEndDate.value, "day")) {
        return startLabel;
    }

    return `${startLabel} – ${endLabel}`;
});

function formatYear(date: Date): string {
    const year = date.getFullYear();

    if (year >= HISTORICAL_CUTOFF_YEAR) {
        return dayjs(date).format("YYYY-MM-DD");
    }

    // ISO 8601: year 0 = 1 BCE, year -1 = 2 BCE, so BCE display = 1 - year
    return year <= 0 ? `${1 - year} BCE` : String(year);
}

function formatBound(date: Date): string {
    if (!yearOnlyBounds) {
        return formatYear(date);
    }
    const year = date.getFullYear();
    return year <= 0 ? `${1 - year} BCE` : String(year);
}

function percentFor(value: number, fallback: number): number {
    if (totalDays.value === 0) {
        return fallback;
    }

    return (value / totalDays.value) * 100;
}

function labelPosition(percent: number): Record<string, string> {
    return {
        left: `${percent}%`,
    };
}

function onSliderUpdate(value: number | number[]): void {
    if (!Array.isArray(value) || value.length < 2) {
        return;
    }

    emit("update:modelValue", [value[0], value[1]]);
}
</script>

<template>
    <div class="time-slider">
        <div class="time-slider-bounds">
            <span class="time-slider-bound">
                {{ boundsStartLabel }}
            </span>
            <span class="time-slider-bound">
                {{ boundsEndLabel }}
            </span>
        </div>

        <div class="time-slider-control">
            <div class="time-slider-terminal time-slider-terminal-start" />
            <div class="time-slider-terminal time-slider-terminal-end" />
            <Slider
                :model-value="modelValue"
                class="time-slider-input"
                :min="0"
                :max="totalDays"
                :step="1"
                :range="true"
                :disabled="disabled"
                @change="onSliderUpdate"
            />
        </div>

        <div
            v-if="showHandleLabels"
            class="time-slider-label-track"
        >
            <div
                v-if="labelsOverlap"
                class="time-slider-label"
                :style="labelPosition(combinedLabelPercent)"
            >
                <div class="time-slider-tick" />
                {{ combinedLabel }}
            </div>

            <template v-else>
                <div
                    class="time-slider-label"
                    :style="labelPosition(handleStartPercent)"
                >
                    <div class="time-slider-tick" />
                    {{ handleStartLabel }}
                </div>

                <div
                    class="time-slider-label"
                    :style="labelPosition(handleEndPercent)"
                >
                    <div class="time-slider-tick" />
                    {{ handleEndLabel }}
                </div>
            </template>
        </div>
    </div>
</template>

<style scoped>
.time-slider {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
}

.time-slider-bounds {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    padding: 0 0.75rem;
}

.time-slider-bound,
.time-slider-label {
    color: var(--p-text-muted-color);
    font-weight: 500;
    font-size: 1rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
    user-select: none;
}

.time-slider-control {
    position: relative;
    display: flex;
    align-items: center;
    min-height: 1.5rem;
    padding: 0 0.75rem;
}

.time-slider-terminal {
    position: absolute;
    top: 50%;
    width: 0.1875rem;
    height: 1.5rem;
    border-radius: 1rem;
    background-color: var(--p-content-border-color);
    transform: translateY(-50%);
    pointer-events: none;
}

.time-slider-terminal-start {
    left: 0.75rem;
}

.time-slider-terminal-end {
    right: 0.75rem;
}

.time-slider-input {
    position: relative;
    z-index: 1;
    width: 100%;
    --p-slider-range-background: var(--p-primary-color);
    --p-slider-handle-background: var(--p-primary-color);
    --p-slider-handle-hover-background: var(--p-primary-hover-color);
}

.time-slider-label-track {
    position: relative;
    min-height: 3.5rem;
    margin: 0 0.75rem;
}

.time-slider-label {
    position: absolute;
    display: flex;
    flex-direction: column;
    align-items: center;
    transform: translateX(-50%);
}

.time-slider-tick {
    width: 0.1875rem;
    height: 0.625rem;
    margin-bottom: 0.25rem;
    border-radius: 1rem;
    background-color: var(--p-content-border-color);
}
</style>
