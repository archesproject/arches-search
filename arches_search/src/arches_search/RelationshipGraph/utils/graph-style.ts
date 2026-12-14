import {
    FADED_CLASS,
    ON_PATH_CLASS,
    REVERSED_CLASS,
    SEED_CLASS,
} from "@/arches_search/RelationshipGraph/utils/graph-elements.ts";

import type { StylesheetJson } from "cytoscape";

export interface GraphTheme {
    text: string;
    background: string;
    edge: string;
    path: string;
}

// A canvas cannot read CSS variables, so the theme is resolved up front and
// these are what it falls back to if a token is missing
const FALLBACK_THEME: GraphTheme = {
    text: "#1e293b",
    background: "#ffffff",
    edge: "#94a3b8",
    path: "#0d9488",
};

const LABEL_FONT_SIZE = 11;
const LABEL_MAX_WIDTH = "110px";
const LABEL_OUTLINE_WIDTH = 2;
const LABEL_MIN_ZOOMED_FONT_SIZE = 8;
const NODE_BORDER_WIDTH = 2;
const SEED_BORDER_WIDTH = 4;
const EDGE_WIDTH = 1.5;
const PATH_BORDER_WIDTH = 4;
const PATH_EDGE_WIDTH = 3.5;
const FADED_OPACITY = 0.3;
const SELECTED_EDGE_WIDTH = 2.5;
const SELECTED_UNDERLAY_OPACITY = 0.2;
const SELECTED_NODE_UNDERLAY_PADDING = 6;
const SELECTED_EDGE_UNDERLAY_PADDING = 4;
const ARROW_SCALE = 0.9;

// Stacking, bottom to top. Cytoscape draws, and hit-tests, nodes above edges
// unless every element compares by z-index alone, so each layer is explicit:
// a path edge then sits above any node off the path, and is clicked first
// where the two overlap.
const EDGE_Z_INDEX = 0;
const NODE_Z_INDEX = 5;
const PATH_EDGE_Z_INDEX = 9;
const RAISED_NODE_Z_INDEX = 10;

const RESOLVED_COLOR_PATTERN = /^(rgb|rgba|#)/;

// Asks the browser to resolve a token (which may itself be a var()) to a
// concrete color, which is what Cytoscape needs. A token the theme does not
// define would resolve to whatever color is inherited, so those are left to
// the fallback.
function resolveColor(
    container: HTMLElement,
    token: string,
    fallback: string,
): string {
    if (!getComputedStyle(container).getPropertyValue(token).trim()) {
        return fallback;
    }

    const probe = document.createElement("span");
    probe.style.color = `var(${token})`;
    container.appendChild(probe);
    const resolved = getComputedStyle(probe).color;
    container.removeChild(probe);
    return RESOLVED_COLOR_PATTERN.test(resolved) ? resolved : fallback;
}

export function readGraphTheme(container: HTMLElement): GraphTheme {
    return {
        text: resolveColor(container, "--p-text-color", FALLBACK_THEME.text),
        background: resolveColor(
            container,
            "--arches-search-card-bg",
            FALLBACK_THEME.background,
        ),
        edge: resolveColor(container, "--p-surface-400", FALLBACK_THEME.edge),
        path: resolveColor(container, "--p-primary-color", FALLBACK_THEME.path),
    };
}

export function buildGraphStylesheet(theme: GraphTheme): StylesheetJson {
    return [
        {
            selector: "node, edge",
            style: {
                "z-index-compare": "manual",
            },
        },
        {
            selector: "node",
            style: {
                "z-index": NODE_Z_INDEX,
                "background-color": "data(color)",
                width: "data(size)",
                height: "data(size)",
                label: "data(label)",
                color: theme.text,
                "font-size": LABEL_FONT_SIZE,
                "text-valign": "bottom",
                "text-halign": "center",
                "text-margin-y": 4,
                "text-wrap": "ellipsis",
                "text-max-width": LABEL_MAX_WIDTH,
                "text-outline-color": theme.background,
                "text-outline-width": LABEL_OUTLINE_WIDTH,
                "min-zoomed-font-size": LABEL_MIN_ZOOMED_FONT_SIZE,
                "border-width": NODE_BORDER_WIDTH,
                "border-color": theme.background,
            },
        },
        {
            selector: `node.${SEED_CLASS}`,
            style: {
                "border-width": SEED_BORDER_WIDTH,
                "border-color": theme.text,
                "font-weight": "bold",
                "z-index": RAISED_NODE_Z_INDEX,
            },
        },
        {
            selector: `node.${ON_PATH_CLASS}`,
            style: {
                "border-width": PATH_BORDER_WIDTH,
                "border-color": theme.path,
                "z-index": RAISED_NODE_Z_INDEX,
            },
        },
        {
            selector: "edge",
            style: {
                width: EDGE_WIDTH,
                "line-color": theme.edge,
                "target-arrow-color": theme.edge,
                "target-arrow-shape": "triangle",
                "arrow-scale": ARROW_SCALE,
                "curve-style": "bezier",
                "z-index": EDGE_Z_INDEX,
            },
        },
        {
            selector: `edge.${ON_PATH_CLASS}`,
            style: {
                width: PATH_EDGE_WIDTH,
                "line-color": theme.path,
                "target-arrow-color": theme.path,
                "z-index": PATH_EDGE_Z_INDEX,
            },
        },
        // The arrow moves to the other end, so it points along the path
        {
            selector: `edge.${ON_PATH_CLASS}.${REVERSED_CLASS}`,
            style: {
                "target-arrow-shape": "none",
                "source-arrow-shape": "triangle",
                "source-arrow-color": theme.path,
            },
        },
        // The element whose details are on show wears a halo, which keeps it
        // apart from the path highlight (a color) and from a seed (a border)
        {
            selector: "node:selected",
            style: {
                "underlay-color": theme.text,
                "underlay-opacity": SELECTED_UNDERLAY_OPACITY,
                "underlay-padding": SELECTED_NODE_UNDERLAY_PADDING,
                "underlay-shape": "ellipse",
            },
        },
        {
            selector: "edge:selected",
            style: {
                width: SELECTED_EDGE_WIDTH,
                "underlay-color": theme.text,
                "underlay-opacity": SELECTED_UNDERLAY_OPACITY,
                "underlay-padding": SELECTED_EDGE_UNDERLAY_PADDING,
            },
        },
        // What is off the path on show recedes, and lets clicks through to the
        // path beneath it. A faded seed drops back among the other nodes.
        {
            selector: `.${FADED_CLASS}`,
            style: {
                opacity: FADED_OPACITY,
                events: "no",
            },
        },
        {
            selector: `node.${FADED_CLASS}`,
            style: {
                "z-index": NODE_Z_INDEX,
            },
        },
    ];
}
