import type { Component } from "vue";

// One kind of result panel, listed in ResultPanels/registry.ts.
//
// The component gets a `target` prop (ResultPanelTarget, or null for a panel
// about the whole result set) and emits `close` to ask to be closed. It is
// created afresh for each target, so it can load what it shows once, in setup.
export interface ResultPanelDefinition {
    id: string;
    component: Component;
    // The side panel widens to at least this share of the page, in percent,
    // while the panel is open, and goes back when it closes.
    minSidePanelSize: number;
}
