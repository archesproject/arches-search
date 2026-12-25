import { resolveDefaultOverlayLayers } from "@/arches_vue_components/components/MapComponent/composables/useMapContext.ts";
import { SEARCH_RESULTS_SOURCE } from "@/arches_search/SimpleSearch/types.ts";

import type {
    MapLayer,
    MapSource,
} from "@/arches_vue_components/components/MapComponent/types.ts";

const SEARCH_RESULTS_FEATURE_ID_PROPERTY = "resourceinstanceid";

// A search map shows the search-only overlays (the results), and keeps the
// default overlays listed but off, so the results are not lost among them.
export function resolveSearchOverlayLayers(
    candidateOverlayLayers: MapLayer[],
): MapLayer[] {
    const searchOnlyOverlays = candidateOverlayLayers.filter(
        (layer) =>
            layer.isoverlay && layer.activated !== false && layer.searchonly,
    );
    const hiddenDefaultOverlays = resolveDefaultOverlayLayers(
        candidateOverlayLayers,
    ).map((layer) => ({ ...layer, addtomap: false }));
    return [...searchOnlyOverlays, ...hiddenDefaultOverlays];
}

// Result features are keyed by resource, so hovering a result card can ring
// every geometry of that resource on the map.
export function resolveSearchMapSources(
    candidateMapSources: MapSource[],
): MapSource[] {
    return candidateMapSources.map((mapSource) => {
        if (mapSource.name !== SEARCH_RESULTS_SOURCE) {
            return mapSource;
        }
        return {
            ...mapSource,
            source: {
                ...mapSource.source,
                promoteId: SEARCH_RESULTS_FEATURE_ID_PROPERTY,
            },
        };
    });
}
