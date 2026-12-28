import type { Map as MaplibreMap } from "maplibre-gl";

// One piece of a map's credit line: plain text, or text that links out
export interface AttributionPart {
    text: string;
    href: string | null;
}

const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:"]);
const LAYER_HIDDEN = "none";

// The credits of the sources the map's visible layers draw from, the same
// ones MapLibre's own attribution control shows. Each is an HTML string as
// the source declares it; duplicates are dropped.
export function readMapAttributions(map: MaplibreMap): string[] {
    const style = map.getStyle();
    const shownSourceIds = new Set<string>();
    for (const layer of style?.layers ?? []) {
        if ("source" in layer && layer.layout?.visibility !== LAYER_HIDDEN) {
            shownSourceIds.add(layer.source);
        }
    }
    const attributions: string[] = [];
    for (const sourceId of shownSourceIds) {
        const attribution = map.getSource(sourceId)?.attribution?.trim();
        if (attribution && !attributions.includes(attribution)) {
            attributions.push(attribution);
        }
    }
    return attributions;
}

function toSafeHref(href: string | null): string | null {
    if (!href) {
        return null;
    }
    try {
        const url = new URL(href, window.location.href);
        return SAFE_LINK_PROTOCOLS.has(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

// Turns credit HTML into text and http(s) links only, so it can be shown
// without inserting markup from the map style into the page
export function parseAttributions(attributions: string[]): AttributionPart[] {
    const parts: AttributionPart[] = [];
    const parser = new DOMParser();

    function addText(text: string, href: string | null): void {
        const previous = parts.at(-1);
        if (previous && previous.href === null && href === null) {
            previous.text += text;
            return;
        }
        parts.push({ text, href });
    }

    function walk(node: Node): void {
        if (node.nodeType === Node.TEXT_NODE) {
            addText(node.textContent ?? "", null);
            return;
        }
        if (node instanceof HTMLAnchorElement) {
            const text = node.textContent ?? "";
            if (text.trim()) {
                addText(text, toSafeHref(node.getAttribute("href")));
            }
            return;
        }
        node.childNodes.forEach(walk);
    }

    attributions.forEach((attribution, index) => {
        if (index > 0) {
            addText(" ", null);
        }
        parser
            .parseFromString(attribution, "text/html")
            .body.childNodes.forEach(walk);
    });

    // Spaces between links are kept; only the ends of the line are trimmed
    const collapsed = parts.map((part) => ({
        ...part,
        text: part.text.replace(/\s+/g, " "),
    }));
    if (collapsed.length > 0) {
        collapsed[0].text = collapsed[0].text.trimStart();
        collapsed[collapsed.length - 1].text =
            collapsed[collapsed.length - 1].text.trimEnd();
    }
    return collapsed.filter((part) => part.text !== "");
}
