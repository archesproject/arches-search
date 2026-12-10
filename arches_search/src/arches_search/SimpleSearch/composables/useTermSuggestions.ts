import { computed, onMounted, ref, useTemplateRef } from "vue";
import { useGettext } from "vue3-gettext";

import AutoComplete from "openvue/autocomplete";

import { fetchSearchTermSuggestions } from "@/arches_search/SimpleSearch/api.ts";
import { SUGGESTION_DATATYPE_STRING } from "@/arches_search/SimpleSearch/components/TermFilter/constants.ts";
import { isControlledTermSuggestion } from "@/arches_search/SimpleSearch/components/TermFilter/suggestion-utils.ts";

import type { AutoCompleteCompleteEvent } from "openvue/autocomplete";
import type { TermSuggestion } from "@/arches_search/SimpleSearch/types.ts";

const TYPEAHEAD_PANEL_RECORDS = "records";
const TYPEAHEAD_PANEL_CONTROLLED_TERMS = "controlled-terms";

type TypeaheadPanel =
    | typeof TYPEAHEAD_PANEL_RECORDS
    | typeof TYPEAHEAD_PANEL_CONTROLLED_TERMS;

interface TypeaheadPanelDefinition {
    id: TypeaheadPanel;
    icon: string;
    label: string;
}

export function useTermSuggestions() {
    const { $gettext } = useGettext();

    const autoCompleteRef =
        useTemplateRef<InstanceType<typeof AutoComplete>>("autoCompleteRef");

    const inputText = ref("");
    const suggestions = ref<Array<TermSuggestion>>([]);
    const suggestionsQuery = ref<string | null>(null);
    const suggestionLoadError = ref<string | null>(null);
    const isOverlayShown = ref(false);
    const typeaheadPanel = ref<TypeaheadPanel>(TYPEAHEAD_PANEL_RECORDS);

    let latestSuggestionRequestId = 0;

    const emptySearchMessage = computed(
        () => suggestionLoadError.value ?? undefined,
    );

    const recordSuggestions = computed<Array<TermSuggestion>>(() =>
        suggestions.value.filter(
            (suggestion) => !isControlledTermSuggestion(suggestion),
        ),
    );

    const controlledTermSuggestions = computed<Array<TermSuggestion>>(() =>
        suggestions.value.filter(isControlledTermSuggestion),
    );

    const typeaheadPanels = computed<TypeaheadPanelDefinition[]>(() => [
        {
            id: TYPEAHEAD_PANEL_RECORDS,
            icon: "pi pi-database",
            label: $gettext("Records (%{count})", {
                count: String(recordSuggestions.value.length),
            }),
        },
        {
            id: TYPEAHEAD_PANEL_CONTROLLED_TERMS,
            icon: "pi pi-tag",
            label: $gettext("Controlled Terms (%{count})", {
                count: String(controlledTermSuggestions.value.length),
            }),
        },
    ]);

    const activeSuggestions = computed<Array<TermSuggestion>>(() => {
        if (typeaheadPanel.value === TYPEAHEAD_PANEL_RECORDS) {
            return recordSuggestions.value;
        }
        return controlledTermSuggestions.value;
    });

    onMounted(() => {
        const autoCompleteElement = autoCompleteRef.value as unknown as {
            $el?: HTMLElement;
        } | null;

        autoCompleteElement?.$el
            ?.querySelector<HTMLInputElement>("input")
            ?.focus();
    });

    function stopStrayLoadingIndicator(): void {
        if (autoCompleteRef.value) {
            (
                autoCompleteRef.value as unknown as { searching: boolean }
            ).searching = false;
        }
    }

    async function onComplete(event: AutoCompleteCompleteEvent): Promise<void> {
        const trimmedQuery = event.query.trim();

        if (trimmedQuery !== inputText.value.trim()) {
            stopStrayLoadingIndicator();
            return;
        }

        const requestId = ++latestSuggestionRequestId;

        if (!trimmedQuery) {
            suggestions.value = [];
            suggestionsQuery.value = null;
            suggestionLoadError.value = null;
            return;
        }

        try {
            suggestionLoadError.value = null;
            const results = await fetchSearchTermSuggestions(trimmedQuery);
            if (requestId !== latestSuggestionRequestId) {
                return;
            }
            suggestions.value = results;
            suggestionsQuery.value = trimmedQuery;
        } catch (error) {
            if (requestId !== latestSuggestionRequestId) {
                return;
            }
            console.error(error);
            suggestions.value = [];
            suggestionsQuery.value = null;
            suggestionLoadError.value =
                (error as Error).message ||
                $gettext("Search suggestions are unavailable.");
        }
    }

    function showOverlay(): void {
        isOverlayShown.value = true;
    }

    function hideOverlay(): void {
        isOverlayShown.value = false;
        typeaheadPanel.value = TYPEAHEAD_PANEL_RECORDS;
    }

    function getNoResultsMessage(): string {
        if (typeaheadPanel.value === TYPEAHEAD_PANEL_RECORDS) {
            return $gettext("No matching records for “%{query}”", {
                query: inputText.value,
            });
        }
        return $gettext("No matching controlled terms for “%{query}”", {
            query: inputText.value,
        });
    }

    function resolveSubmitCandidate(): TermSuggestion | null {
        const trimmedInputText = inputText.value.trim();
        const suggestionsMatchInput =
            suggestionsQuery.value === trimmedInputText;

        if (suggestionsMatchInput && suggestions.value.length > 1) {
            return suggestions.value[0];
        }

        if (trimmedInputText) {
            return {
                id: Date.now(),
                datatype: SUGGESTION_DATATYPE_STRING,
                text: trimmedInputText,
            };
        }

        return null;
    }

    function markSuggestionHandled(): void {
        suggestionsQuery.value = null;
        latestSuggestionRequestId += 1;
        stopStrayLoadingIndicator();
    }

    return {
        autoCompleteRef,
        inputText,
        isOverlayShown,
        typeaheadPanel,
        emptySearchMessage,
        typeaheadPanels,
        activeSuggestions,
        onComplete,
        showOverlay,
        hideOverlay,
        getNoResultsMessage,
        resolveSubmitCandidate,
        markSuggestionHandled,
    };
}
