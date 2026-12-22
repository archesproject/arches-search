import { inject } from "vue";

import type { DeepReadonly, InjectionKey, Ref } from "vue";

// Result panels slide in over a search page's side panel to show something
// about one search result (a card's resource) or about the whole result set.
// The page hosts them; anything inside it, such as a result card, opens them
// through the ResultPanels it provides under RESULT_PANELS_KEY.

export const REPORT_PANEL_ID = "report" as const;

// The resource a panel is about. Panels about the whole result set open
// without one.
export interface ResultPanelTarget {
    resourceInstanceId: string;
    graphSlug: string;
    displayName: string;
}

export interface OpenResultPanel {
    panelId: string;
    target: ResultPanelTarget | null;
}

export interface ResultPanels {
    openPanel: DeepReadonly<Ref<OpenResultPanel | null>>;
    hasPanel: (panelId: string) => boolean;
    open: (panelId: string, target?: ResultPanelTarget | null) => void;
    close: () => void;
}

export const RESULT_PANELS_KEY: InjectionKey<ResultPanels> =
    Symbol("resultPanels");

// Null on a page that hosts no result panels, so callers can fall back to
// something else, such as opening the report in a new tab.
export function useResultPanels(): ResultPanels | null {
    return inject(RESULT_PANELS_KEY, null);
}

export function isPanelOpenFor(
    resultPanels: ResultPanels | null,
    resourceInstanceId: string,
    panelId?: string,
): boolean {
    const openPanel = resultPanels?.openPanel.value;
    if (!openPanel || openPanel.target === null) {
        return false;
    }
    if (panelId !== undefined && openPanel.panelId !== panelId) {
        return false;
    }
    return openPanel.target.resourceInstanceId === resourceInstanceId;
}
