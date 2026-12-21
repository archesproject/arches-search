import { defineAsyncComponent } from "vue";

import { REPORT_PANEL_ID } from "@/arches_search/ResultPanels/result-panels.ts";
import { REPORT_PANEL_SIZE } from "@/arches_search/SimpleSearch/side-panel-sizes.ts";

import type { ResultPanelDefinition } from "@/arches_search/ResultPanels/types.ts";

// The result panels every search page offers. To add one, write a component
// that takes a `target` prop and emits `close` (see ResultPanelDefinition),
// list it here with the width it needs (minSidePanelSize, a percentage of the
// page), and open it with useResultPanels().open(id, target), from a result
// card for one result or from the toolbar for the whole result set.
export const DEFAULT_RESULT_PANELS: ResultPanelDefinition[] = [
    {
        id: REPORT_PANEL_ID,
        // Loaded on first use: it brings the report's components with it
        component: defineAsyncComponent(
            () =>
                import(
                    "@/arches_search/ResultPanels/components/ReportPanel/ReportPanel.vue"
                ),
        ),
        // Set per project in SimpleSearch/side-panel-sizes.ts
        minSidePanelSize: REPORT_PANEL_SIZE,
    },
];
