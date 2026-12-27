import { computed, onMounted, onUnmounted, provide, ref } from "vue";

import { provideResultPanelHost } from "@/arches_search/ResultPanels/composables/useResultPanelHost.ts";
import { DEFAULT_RESULT_PANELS } from "@/arches_search/ResultPanels/registry.ts";
import { provideRelatedResourceIds } from "@/arches_search/SimpleSearch/composables/useRelatedResourceIds.ts";
import { MAP_PANEL_SIZE } from "@/arches_search/SimpleSearch/side-panel-sizes.ts";
import { isUnclaimedEscape } from "@/arches_search/SimpleSearch/utils/side-panel-escape.ts";

import type { CSSProperties } from "vue";
import type { ResultPanelDefinition } from "@/arches_search/ResultPanels/types.ts";

const SIDE_PANEL_SIZE = 40;
const IDLE_PANEL_SIZE = 27;
const SIDE_PANEL_MIN_SIZE = 15;
// OpenVue's Splitter (default gutterSize=4, unless overridden via a
// gutter-size prop on <Splitter> — this app doesn't set one) always writes
// flex-basis as `calc(X% - gutterCount * gutterSize px)`, never a bare
// percentage, both on init and on every drag frame. Splitter re-renders
// itself on every mousemove regardless of whether we listen to its "resize"
// event (its own internal prevSize is reactive), which re-evaluates this
// slot and reasserts sidePanelStyle's own flex-basis right after OpenVue's
// write. A bare percentage here loses that fight on every single frame,
// snapping the panel edge a few px back and reading as stutter on a slow
// drag — matching OpenVue's own compensated value exactly makes the
// reassertion a no-op instead. Two panels means exactly one gutter.
const SPLITTER_GUTTER_SIZE_PX = 4;
const FLEX_TRANSITION = "240ms ease" as const;
const BORDER_TRANSITION = "180ms ease" as const;
const SIDE_PANEL_SWITCH_DELAY_MS = 240;
const IDLE_PANEL = "idle" as const;
const ATTRIBUTE_FILTERS_PANEL = "attribute-filters" as const;
const TIME_FILTER_PANEL = "time-filter" as const;
const MAP_FILTER_PANEL = "map-filter" as const;
const SAVED_SEARCHES_PANEL = "saved-searches" as const;
const EXPORT_RESULTS_PANEL = "export-results" as const;
const RELATED_RESOURCES_PANEL = "related-resources" as const;
const OPERAND_PANEL = "operand" as const;
const MAX_RELATED_RESOURCES = 2;
const RELATED_RESOURCES_PANEL_SIZE = 35;
const RELATED_RESOURCES_GRAPH_PANEL_SIZE = 65;

interface SplitterResizeEvent {
    sizes?: number[];
}

export interface RelatedResource {
    id: string;
    title: string;
}

type SidePanelType =
    | typeof IDLE_PANEL
    | typeof ATTRIBUTE_FILTERS_PANEL
    | typeof TIME_FILTER_PANEL
    | typeof MAP_FILTER_PANEL
    | typeof SAVED_SEARCHES_PANEL
    | typeof EXPORT_RESULTS_PANEL
    | typeof RELATED_RESOURCES_PANEL
    | typeof OPERAND_PANEL;

const PANEL_SIZES: Record<SidePanelType, number> = {
    [IDLE_PANEL]: IDLE_PANEL_SIZE,
    [ATTRIBUTE_FILTERS_PANEL]: 27,
    [TIME_FILTER_PANEL]: SIDE_PANEL_SIZE,
    [MAP_FILTER_PANEL]: MAP_PANEL_SIZE,
    [SAVED_SEARCHES_PANEL]: 27,
    [EXPORT_RESULTS_PANEL]: 27,
    [RELATED_RESOURCES_PANEL]: RELATED_RESOURCES_PANEL_SIZE,
    [OPERAND_PANEL]: SIDE_PANEL_SIZE,
};

// Also hosts the page's result panels (a result's report, ...), which slide
// in over the side panel: opening one widens the side panel to the panel's
// minimum, and opening a side panel closes it.
export function useSidePanel(
    resultPanelDefinitions: ResultPanelDefinition[] = DEFAULT_RESULT_PANELS,
) {
    // The side panel always shows *something* — it defaults to the idle
    // "explore your results" tile grid rather than collapsing away, so
    // activeSidePanel is never null.
    const activeSidePanel = ref<SidePanelType>(IDLE_PANEL);
    const sidePanelBasis = ref(PANEL_SIZES[IDLE_PANEL]);
    // The width the active panel last opened at, before any user resizing
    let requestedPanelSize = PANEL_SIZES[IDLE_PANEL];
    const isSplitterResizing = ref(false);
    const isSidePanelVisible = ref(true);
    const relatedResources = ref<RelatedResource[]>([]);

    let switchTimer: ReturnType<typeof setTimeout> | null = null;
    // What had focus when a panel opened (its toolbar button, say), for
    // Escape to put focus back on
    let focusBeforeOpen: HTMLElement | null = null;
    // How wide the panel was before the graph widened it, to go back to
    let basisBeforeGraph: number | null = null;
    // How wide it was made, to tell whether the user has resized it since
    let basisWithGraph: number | null = null;
    // The same two, for a result panel
    let basisBeforeResultPanel: number | null = null;
    let basisWithResultPanel: number | null = null;

    const resultPanelHost = provideResultPanelHost(resultPanelDefinitions, {
        onOpen: widenForResultPanel,
        onClose: narrowAfterResultPanel,
    });

    const isIdle = computed<boolean>(
        () => activeSidePanel.value === IDLE_PANEL,
    );

    const isAttributeFiltersOpen = computed<boolean>(
        () => activeSidePanel.value === ATTRIBUTE_FILTERS_PANEL,
    );

    const isTimeFilterOpen = computed<boolean>(
        () => activeSidePanel.value === TIME_FILTER_PANEL,
    );

    const isMapFilterOpen = computed<boolean>(
        () => activeSidePanel.value === MAP_FILTER_PANEL,
    );

    const isSavedSearchesOpen = computed<boolean>(
        () => activeSidePanel.value === SAVED_SEARCHES_PANEL,
    );

    const isExportResultsOpen = computed<boolean>(
        () => activeSidePanel.value === EXPORT_RESULTS_PANEL,
    );

    const isRelatedResourcesOpen = computed<boolean>(
        () => activeSidePanel.value === RELATED_RESOURCES_PANEL,
    );

    const isOperandPanelOpen = computed<boolean>(
        () => activeSidePanel.value === OPERAND_PANEL,
    );

    // Kept as separate names for the SimpleSearch.vue v-if chain; identical
    // to the "*Open" computeds now that the panel never fully unmounts.
    const isAttributeFiltersActive = isAttributeFiltersOpen;
    const isTimeFilterActive = isTimeFilterOpen;
    const isMapFilterActive = isMapFilterOpen;
    const isSavedSearchesActive = isSavedSearchesOpen;
    const isExportResultsActive = isExportResultsOpen;

    const resultsPanelSize = computed<number>(() => 100 - sidePanelBasis.value);

    const visibleSidePanelSize = computed<number>(() => sidePanelBasis.value);

    const sidePanelMinSize = computed<number>(() => SIDE_PANEL_MIN_SIZE);

    const sidePanelContentClass = computed<Record<string, boolean>>(() => ({
        "side-panel-content-open": isSidePanelVisible.value,
    }));

    const sidePanelTransition = computed<string>(() => {
        if (isSplitterResizing.value) {
            return `border-inline-start-color ${BORDER_TRANSITION}`;
        }
        return [
            `flex-basis ${FLEX_TRANSITION}`,
            `max-width ${FLEX_TRANSITION}`,
            `border-inline-start-color ${BORDER_TRANSITION}`,
        ].join(", ");
    });

    const sidePanelStyle = computed<CSSProperties>(() => {
        const panelSize = `calc(${sidePanelBasis.value}% - ${SPLITTER_GUTTER_SIZE_PX}px)`;
        return {
            flexGrow: "0",
            flexShrink: "0",
            flexBasis: panelSize,
            maxWidth: panelSize,
            minWidth: "0",
            borderInlineStartColor: "var(--p-content-border-color)",
            transition: sidePanelTransition.value,
            pointerEvents: "auto",
        };
    });

    function clearSwitchTimer(): void {
        if (switchTimer !== null) {
            clearTimeout(switchTimer);
            switchTimer = null;
        }
    }

    function applyPanel(nextPanel: SidePanelType, panelSize: number): void {
        if (nextPanel !== RELATED_RESOURCES_PANEL) {
            relatedResources.value = [];
        }
        activeSidePanel.value = nextPanel;
        sidePanelBasis.value = panelSize;
        requestedPanelSize = panelSize;
        basisBeforeGraph = null;
        basisWithGraph = null;
        isSidePanelVisible.value = true;
    }

    // A panel already open keeps a width the user chose, unless it is asked
    // for a different width than it opened at (an operand panel moving from
    // a date to a map, say)
    function switchToPanel(
        nextPanel: SidePanelType,
        panelSize: number = PANEL_SIZES[nextPanel],
    ): void {
        clearSwitchTimer();
        resultPanelHost.close();

        if (activeSidePanel.value === IDLE_PANEL && nextPanel !== IDLE_PANEL) {
            focusBeforeOpen =
                document.activeElement instanceof HTMLElement
                    ? document.activeElement
                    : null;
        }

        if (nextPanel === activeSidePanel.value) {
            if (panelSize !== requestedPanelSize) {
                sidePanelBasis.value = panelSize;
                requestedPanelSize = panelSize;
            }
            isSidePanelVisible.value = true;
            return;
        }

        isSidePanelVisible.value = false;
        switchTimer = setTimeout(() => {
            applyPanel(nextPanel, panelSize);
            switchTimer = null;
        }, SIDE_PANEL_SWITCH_DELAY_MS);
    }

    function closeSidePanel(): void {
        switchToPanel(IDLE_PANEL);
    }

    // Escape, wherever focus is, closes what is on top: a report over the
    // side panel, else the open panel, as its Close button does. Focus goes
    // back where it was when the panel opened. Returns whether it closed one.
    function dismissSidePanel(event: KeyboardEvent): boolean {
        if (!isUnclaimedEscape(event)) {
            return false;
        }
        if (resultPanelHost.openPanel.value !== null) {
            event.preventDefault();
            resultPanelHost.dismiss();
            return true;
        }
        if (activeSidePanel.value === IDLE_PANEL) {
            return false;
        }
        event.preventDefault();
        const elementToFocus = focusBeforeOpen;
        focusBeforeOpen = null;
        closeSidePanel();
        if (elementToFocus?.isConnected) {
            elementToFocus.focus({ preventScroll: true });
        }
        return true;
    }

    function viewRelatedResource(resource: RelatedResource): void {
        const selected = relatedResources.value;
        if (!selected.some((related) => related.id === resource.id)) {
            // Past the limit the newest resource replaces the last one
            relatedResources.value = [
                ...selected.slice(0, MAX_RELATED_RESOURCES - 1),
                resource,
            ];
        }
        switchToPanel(RELATED_RESOURCES_PANEL);
    }

    // The graph is what needs the room, so the panel widens for it and goes back
    // afterwards. A panel the user has already made wider is left as it is, and
    // so is one the user has resized while the graph was open.
    function setRelatedResourcesGraphVisible(isVisible: boolean): void {
        if (activeSidePanel.value !== RELATED_RESOURCES_PANEL) return;

        if (isVisible) {
            basisBeforeGraph ??= sidePanelBasis.value;
            sidePanelBasis.value = Math.max(
                sidePanelBasis.value,
                RELATED_RESOURCES_GRAPH_PANEL_SIZE,
            );
            basisWithGraph = sidePanelBasis.value;
        } else if (basisBeforeGraph !== null) {
            if (sidePanelBasis.value === basisWithGraph) {
                sidePanelBasis.value = basisBeforeGraph;
            }
            basisBeforeGraph = null;
            basisWithGraph = null;
        }
    }

    function removeRelatedResource(resourceId: string): void {
        relatedResources.value = relatedResources.value.filter(
            (related) => related.id !== resourceId,
        );
        if (relatedResources.value.length === 0) {
            closeSidePanel();
        }
    }

    provide("viewRelatedResource", viewRelatedResource);
    provideRelatedResourceIds(
        computed<string[]>(() =>
            relatedResources.value.map((related) => related.id),
        ),
    );

    function toggleSidePanel(panelType: SidePanelType): void {
        // Its button, pressed while a result panel covers it, uncovers it
        // rather than closing it
        if (
            resultPanelHost.openPanel.value !== null &&
            activeSidePanel.value === panelType
        ) {
            resultPanelHost.close();
            return;
        }
        const next =
            activeSidePanel.value === panelType ? IDLE_PANEL : panelType;
        switchToPanel(next);
    }

    // Like the relationship graph: a side panel already as wide is left as it
    // is, and so is one the user has resized while the result panel was open.
    function widenForResultPanel(definition: ResultPanelDefinition): void {
        basisBeforeResultPanel ??= sidePanelBasis.value;
        sidePanelBasis.value = Math.max(
            sidePanelBasis.value,
            definition.minSidePanelSize,
        );
        basisWithResultPanel = sidePanelBasis.value;
    }

    function narrowAfterResultPanel(): void {
        if (
            basisBeforeResultPanel !== null &&
            sidePanelBasis.value === basisWithResultPanel
        ) {
            sidePanelBasis.value = basisBeforeResultPanel;
        }
        basisBeforeResultPanel = null;
        basisWithResultPanel = null;
    }

    function onSplitterResize(event: SplitterResizeEvent): void {
        const size = event.sizes?.[1];
        if (typeof size === "number" && size > 0) {
            sidePanelBasis.value = size;
        }
    }

    function onSplitterResizeEnd(event: SplitterResizeEvent): void {
        onSplitterResize(event);
        isSplitterResizing.value = false;
    }

    function onSplitterResizeStart(): void {
        isSplitterResizing.value = true;
    }

    function onToggleAttributeFilters(): void {
        toggleSidePanel(ATTRIBUTE_FILTERS_PANEL);
    }

    function onToggleTimeFilter(): void {
        toggleSidePanel(TIME_FILTER_PANEL);
    }

    function onToggleMapFilter(): void {
        toggleSidePanel(MAP_FILTER_PANEL);
    }

    function onToggleSavedSearches(): void {
        toggleSidePanel(SAVED_SEARCHES_PANEL);
    }

    function onToggleExportResults(): void {
        toggleSidePanel(EXPORT_RESULTS_PANEL);
    }

    // Non-toggling opens, distinct from the onToggle* functions above: an
    // active-filter chip's click-to-edit action must always land on its
    // panel, even if that panel is already open — toggling would close it.
    function openAttributeFilters(): void {
        switchToPanel(ATTRIBUTE_FILTERS_PANEL);
    }

    function openTimeFilter(): void {
        switchToPanel(TIME_FILTER_PANEL);
    }

    function openMapFilter(): void {
        switchToPanel(MAP_FILTER_PANEL);
    }

    function openSavedSearches(): void {
        switchToPanel(SAVED_SEARCHES_PANEL);
    }

    // An operand editor that needs more room, such as a map, asks for it
    function openOperandPanel(
        panelSize: number = PANEL_SIZES[OPERAND_PANEL],
    ): void {
        switchToPanel(OPERAND_PANEL, panelSize);
    }

    // On the document, as focus is often outside the panel: on the toolbar
    // button that opened it, or nowhere after a click on the panel itself
    function onDocumentKeydown(event: KeyboardEvent): void {
        dismissSidePanel(event);
    }

    onMounted(() => document.addEventListener("keydown", onDocumentKeydown));
    onUnmounted(() => {
        clearSwitchTimer();
        document.removeEventListener("keydown", onDocumentKeydown);
    });

    return {
        isIdle,
        isAttributeFiltersActive,
        isAttributeFiltersOpen,
        isMapFilterActive,
        isMapFilterOpen,
        isSavedSearchesActive,
        isSavedSearchesOpen,
        isExportResultsActive,
        isExportResultsOpen,
        isTimeFilterActive,
        isTimeFilterOpen,
        isRelatedResourcesOpen,
        isOperandPanelOpen,
        relatedResources,
        resultPanelHost,
        resultsPanelSize,
        visibleSidePanelSize,
        sidePanelMinSize,
        sidePanelContentClass,
        sidePanelStyle,
        closeSidePanel,
        dismissSidePanel,
        removeRelatedResource,
        setRelatedResourcesGraphVisible,
        onToggleAttributeFilters,
        onToggleMapFilter,
        onToggleSavedSearches,
        onToggleExportResults,
        onToggleTimeFilter,
        openAttributeFilters,
        openMapFilter,
        openSavedSearches,
        openOperandPanel,
        openTimeFilter,
        onSplitterResizeStart,
        onSplitterResize,
        onSplitterResizeEnd,
    };
}
