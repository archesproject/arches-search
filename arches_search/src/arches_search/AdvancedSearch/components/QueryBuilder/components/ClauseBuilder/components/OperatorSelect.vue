<script setup lang="ts">
import {
    computed,
    nextTick,
    onBeforeUnmount,
    onMounted,
    ref,
    useTemplateRef,
} from "vue";
import { useGettext } from "vue3-gettext";

import Select from "openvue/select";

import { operatorExplanationsFor } from "@/arches_search/AdvancedSearch/utils/operator-explanations.ts";

import type { AdvancedSearchFacet } from "@/arches_search/AdvancedSearch/types.ts";
import type {
    OperatorExplanations,
    OperatorGroup,
} from "@/arches_search/AdvancedSearch/utils/operator-explanations.ts";

const UPDATE_MODEL_VALUE_EVENT = "update:model-value" as const;
const NO_HOVER_MEDIA_QUERY = "(hover: none)";
// OpenVue marks the option under the pointer or the arrow keys with this.
const HIGHLIGHTED_OPTION_SELECTOR = ".p-focus [data-operator]";
const OVERLAY_SELECTOR = ".p-select-overlay";
const EXPLAINED_OVERLAY_CLASS = "operator-select-overlay";
const TOUCH_OVERLAY_CLASS = "operator-select-overlay-touch";

const {
    modelValue,
    options,
    disabled,
    datatype,
    fieldLabel,
    valuesText,
    secondValueText = "",
    accessibleLabel = "",
} = defineProps<{
    modelValue: string | null;
    options: AdvancedSearchFacet[];
    disabled: boolean;
    datatype: string | undefined;
    fieldLabel: string;
    valuesText: string;
    secondValueText?: string;
    // Read by screen readers in place of "Operator", e.g. a visible label's text.
    accessibleLabel?: string;
}>();

const emit = defineEmits<{
    (event: typeof UPDATE_MODEL_VALUE_EVENT, operator: string | null): void;
}>();

const { $gettext } = useGettext();

const explanationElement = useTemplateRef<HTMLElement>("explanation");

const previewedOperator = ref<string | null>(null);
const isTouch = ref(false);

const explanations = computed<OperatorExplanations | null>(() =>
    operatorExplanationsFor(datatype, options),
);

const isExplained = computed<boolean>(() => explanations.value !== null);

const groupedOptions = computed<OperatorGroup[]>(
    () => explanations.value?.groupOperators(options, $gettext) ?? [],
);

const helpText = computed<string>(() =>
    isTouch.value
        ? $gettext(
              "Tap i to see what an operator will find. Tap its name to choose it.",
          )
        : $gettext("Point to an operator to see what it will find."),
);

// Taken from the grouped list, which may relabel an operator ("<" as
// "is before").
const previewedLabel = computed<string>(
    () =>
        groupedOptions.value
            .flatMap((group) => group.items)
            .find((facet) => facet.operator === previewedOperator.value)
            ?.label ?? "",
);

const previewedSentence = computed<string>(() => {
    if (!previewedOperator.value || !explanations.value) {
        return "";
    }
    return (
        explanations.value.describe(
            previewedOperator.value,
            { fieldLabel, valuesText, secondValueText },
            $gettext,
        ) ?? ""
    );
});

const overlayClasses = computed<string[]>(() =>
    isTouch.value
        ? [EXPLAINED_OVERLAY_CLASS, TOUCH_OVERLAY_CLASS]
        : [EXPLAINED_OVERLAY_CLASS],
);

let noHoverMediaQuery: MediaQueryList | null = null;
let highlightObserver: MutationObserver | null = null;

onMounted(() => {
    if (typeof window.matchMedia !== "function") {
        return;
    }
    noHoverMediaQuery = window.matchMedia(NO_HOVER_MEDIA_QUERY);
    isTouch.value = noHoverMediaQuery.matches;
    noHoverMediaQuery.addEventListener("change", onNoHoverChange);
});

onBeforeUnmount(() => {
    noHoverMediaQuery?.removeEventListener("change", onNoHoverChange);
    stopFollowingHighlight();
});

function onNoHoverChange(event: MediaQueryListEvent): void {
    isTouch.value = event.matches;
}

function onShow(): void {
    previewedOperator.value = modelValue ?? options[0]?.operator ?? null;
    if (!isExplained.value) {
        return;
    }
    void nextTick(startFollowingHighlight);
}

function onHide(): void {
    stopFollowingHighlight();
}

// On a pointer device the panel follows the highlighted option; on touch
// there is no hover, so only the i buttons change it.
function startFollowingHighlight(): void {
    const overlay = explanationElement.value?.closest(OVERLAY_SELECTOR);
    if (!overlay) {
        return;
    }
    highlightObserver = new MutationObserver(() => {
        if (isTouch.value) {
            return;
        }
        const highlighted = overlay.querySelector<HTMLElement>(
            HIGHLIGHTED_OPTION_SELECTOR,
        );
        if (highlighted?.dataset.operator) {
            previewedOperator.value = highlighted.dataset.operator;
        }
    });
    highlightObserver.observe(overlay, {
        attributes: true,
        attributeFilter: ["class"],
        subtree: true,
    });
}

function stopFollowingHighlight(): void {
    highlightObserver?.disconnect();
    highlightObserver = null;
}

function previewOperator(operator: string): void {
    previewedOperator.value = operator;
}
</script>

<template>
    <Select
        v-if="isExplained"
        option-label="label"
        option-value="operator"
        option-group-label="label"
        option-group-children="items"
        :model-value="modelValue"
        :options="groupedOptions"
        :disabled="disabled"
        :placeholder="$gettext('Select an operator')"
        :aria-label="accessibleLabel || $gettext('Operator')"
        :pt="{ overlay: { class: overlayClasses } }"
        @update:model-value="emit(UPDATE_MODEL_VALUE_EVENT, $event)"
        @show="onShow"
        @hide="onHide"
    >
        <template #header>
            <p class="operator-select-help">{{ helpText }}</p>
        </template>
        <template #option="{ option }">
            <span
                class="operator-select-option"
                :class="{
                    'operator-select-option-previewed':
                        isTouch && previewedOperator === option.operator,
                }"
                :data-operator="option.operator"
            >
                <span>{{ option.label }}</span>
                <button
                    v-if="isTouch"
                    type="button"
                    class="operator-select-info"
                    :aria-label="
                        $gettext(
                            'What does %{operator} find?',
                            { operator: option.label },
                            true,
                        )
                    "
                    :aria-pressed="previewedOperator === option.operator"
                    @mousedown.prevent.stop
                    @click.prevent.stop="previewOperator(option.operator)"
                >
                    <span aria-hidden="true">i</span>
                </button>
            </span>
        </template>
        <template #footer>
            <div
                ref="explanation"
                class="operator-select-explanation"
                aria-live="polite"
            >
                <span class="operator-select-explanation-label">
                    {{ previewedLabel }}
                </span>
                <span>{{ previewedSentence }}</span>
            </div>
        </template>
    </Select>
    <Select
        v-else
        option-label="label"
        option-value="operator"
        :model-value="modelValue"
        :options="options"
        :disabled="disabled"
        :placeholder="$gettext('Select an operator')"
        :aria-label="accessibleLabel || $gettext('Operator')"
        @update:model-value="emit(UPDATE_MODEL_VALUE_EVENT, $event)"
    />
</template>

<style scoped>
/* The overlay is teleported to <body> and gets its class through pass-through
   options, so it cannot carry this component's scope attribute. Header,
   option and footer slot content is scoped as usual. Grid: the header spans
   both columns, the option list sits left and the explanation right.
   Arches core's ResourceInstanceSelectWidgetEditor ships unscoped rules that
   turn every .p-select-overlay into a flex column and give the list
   container order: 2, so this layout uses a two-class selector and places
   every part explicitly instead of relying on source order. */
:global(.p-select-overlay.operator-select-overlay) {
    display: grid;
    /* Every page that opens it, not only Advanced Search, whose own global
       rule sets its overlays to this size. */
    font-size: 1.2rem;
    grid-template-columns: minmax(11rem, auto) 19rem;
    grid-template-rows: auto auto;
    max-inline-size: calc(100vw - 3.2rem);
}

:global(.operator-select-overlay > .p-select-list-container) {
    grid-row: 2;
    grid-column: 1;
    order: 0;
}

:global(.operator-select-overlay-touch .p-select-option) {
    min-block-size: 4.4rem;
    padding-block: 0;
    padding-inline-end: 0.2rem;
}

.operator-select-help {
    grid-row: 1;
    grid-column: 1 / -1;
    margin: 0;
    padding: 0.8rem 1.2rem;
    border-block-end: 0.1rem solid var(--p-content-border-color);
    color: var(--p-text-muted-color);
    font-size: 1.2rem;
    line-height: 1.4;
}

.operator-select-option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    inline-size: 100%;
    min-inline-size: 0;
}

.operator-select-option.operator-select-option-previewed {
    font-weight: 600;
}

/* A 4.4rem tap target around a 2.2rem circle */
.operator-select-option .operator-select-info {
    display: grid;
    flex: none;
    place-items: center;
    inline-size: 4.4rem;
    block-size: 4.4rem;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--p-primary-color);
    cursor: pointer;
}

.operator-select-option .operator-select-info span {
    display: grid;
    place-items: center;
    inline-size: 2.2rem;
    block-size: 2.2rem;
    border: 0.1rem solid var(--p-primary-color);
    border-radius: 50%;
    font-size: 1.2rem;
    font-style: italic;
    font-weight: 600;
}

.operator-select-option .operator-select-info[aria-pressed="true"] span {
    background: var(--p-primary-color);
    color: var(--p-primary-contrast-color);
}

.operator-select-option .operator-select-info:focus-visible {
    border-radius: 50%;
    outline: 0.2rem solid var(--p-primary-color);
    outline-offset: -0.4rem;
}

.operator-select-explanation {
    grid-row: 2;
    grid-column: 2;
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    min-inline-size: 0;
    padding: 1rem 1.2rem;
    border-inline-start: 0.1rem solid var(--p-content-border-color);
    font-size: 1.2rem;
    line-height: 1.45;
}

.operator-select-explanation .operator-select-explanation-label {
    color: var(--p-primary-color);
    font-size: 1.2rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
}

/* Media query rems use the browser's 16px default: stack below about 576px. */
@media (max-width: 36rem) {
    :global(.p-select-overlay.operator-select-overlay) {
        grid-template-columns: 1fr;
        grid-template-rows: auto auto auto;
    }

    .operator-select-explanation {
        grid-row: 3;
        grid-column: 1;
        border-block-start: 0.1rem solid var(--p-content-border-color);
        border-inline-start: 0;
    }
}
</style>
