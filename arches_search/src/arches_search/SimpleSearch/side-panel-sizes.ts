/**
 * How wide the search pages' side panels open, as a percentage of the page.
 *
 * A project changes them by overriding this file at the same path in its own
 * src folder (src/arches_search/SimpleSearch/side-panel-sizes.ts). The
 * override replaces this whole file, so it must export every constant below.
 *
 * A result panel added in ResultPanels/registry.ts sets its own width there
 * (minSidePanelSize); it can use a constant from here to stay configurable.
 */

// The map panel, in Simple Search and Advanced Search.
export const MAP_PANEL_SIZE = 55;

// The report panel that View Report on a result card opens. It covers the side
// panel, which widens to this size while it is open, unless the side panel is
// already wider (the map, or a panel the user has widened).
export const REPORT_PANEL_SIZE = 55;
