import { watch } from "vue";

import {
    BUFFER_LAYER_ID,
    DRAW_FEATURE_COLOR,
    DRAW_LAYER_ID_PREFIX,
    SELECTION_EDGE_COLOR,
} from "@/arches_vue_components/components/MapComponent/constants.ts";

import type { Ref, ShallowRef } from "vue";
import type { FeatureCollection } from "geojson";
import type {
    ExpressionSpecification,
    GeoJSONSource,
    LayerSpecification,
    Map as MaplibreMap,
} from "maplibre-gl";
import type MapComponent from "@/arches_vue_components/components/MapComponent/MapComponent.vue";

const STYLE_LOAD_EVENT = "style.load";
const AREA_SOURCE_ID = "arches-search-advanced-query-areas";
const AREA_FILL_LAYER_ID = `${AREA_SOURCE_ID}-fill`;
const AREA_EDGE_LAYER_ID = `${AREA_SOURCE_ID}-edge`;
const AREA_LINE_LAYER_ID = `${AREA_SOURCE_ID}-line`;
const AREA_POINT_LAYER_ID = `${AREA_SOURCE_ID}-point`;
const AREA_LAYER_IDS = [
    AREA_FILL_LAYER_ID,
    AREA_EDGE_LAYER_ID,
    AREA_LINE_LAYER_ID,
    AREA_POINT_LAYER_ID,
];
const EMPTY_AREAS: FeatureCollection = {
    type: "FeatureCollection",
    features: [],
};
const IS_POLYGON: ExpressionSpecification = [
    "in",
    ["geometry-type"],
    ["literal", ["Polygon", "MultiPolygon"]],
];
const IS_POINT: ExpressionSpecification = [
    "in",
    ["geometry-type"],
    ["literal", ["Point", "MultiPoint"]],
];
const IS_NOT_POINT: ExpressionSpecification = ["!", IS_POINT];

// The areas of an advanced query, drawn read-only in the teal of drawn
// shapes with a dashed outline: they belong to the query and are edited in
// Advanced Search, not drawn here.
const AREA_LAYERS: LayerSpecification[] = [
    {
        id: AREA_FILL_LAYER_ID,
        type: "fill",
        source: AREA_SOURCE_ID,
        filter: IS_POLYGON,
        paint: { "fill-color": DRAW_FEATURE_COLOR, "fill-opacity": 0.1 },
    },
    {
        id: AREA_EDGE_LAYER_ID,
        type: "line",
        source: AREA_SOURCE_ID,
        filter: IS_NOT_POINT,
        layout: { "line-join": "round" },
        paint: {
            "line-color": SELECTION_EDGE_COLOR,
            "line-opacity": 0.5,
            "line-width": 4,
        },
    },
    {
        id: AREA_LINE_LAYER_ID,
        type: "line",
        source: AREA_SOURCE_ID,
        filter: IS_NOT_POINT,
        layout: { "line-join": "round" },
        paint: {
            "line-color": DRAW_FEATURE_COLOR,
            "line-width": 2.5,
            "line-dasharray": [2, 1.5],
        },
    },
    {
        id: AREA_POINT_LAYER_ID,
        type: "circle",
        source: AREA_SOURCE_ID,
        filter: IS_POINT,
        paint: {
            "circle-color": DRAW_FEATURE_COLOR,
            "circle-radius": 5,
            "circle-stroke-color": SELECTION_EDGE_COLOR,
            "circle-stroke-width": 1.5,
        },
    },
];

export function useAdvancedQueryAreaLayers(
    mapComponentRef: Readonly<
        ShallowRef<InstanceType<typeof MapComponent> | null>
    >,
    areas: Readonly<Ref<FeatureCollection | null>>,
): { showAdvancedQueryAreas: () => void } {
    watch(areas, showAdvancedQueryAreas);

    // Adds the layers or updates their areas, and keeps them above the
    // results and below shapes the user draws. Overlays added since go in
    // under drawn shapes too, so this runs again after they change.
    function showAdvancedQueryAreas(): void {
        const map = mapComponentRef.value?.map;
        if (!map) {
            return;
        }
        // isStyleLoaded() is false while any source is still loading tiles,
        // which on a busy map can be always; the style itself is what counts
        try {
            addOrUpdateLayers(map);
        } catch {
            map.once(STYLE_LOAD_EVENT, showAdvancedQueryAreas);
        }
    }

    function addOrUpdateLayers(map: MaplibreMap): void {
        const data = areas.value ?? EMPTY_AREAS;
        const source = map.getSource<GeoJSONSource>(AREA_SOURCE_ID);
        if (source) {
            source.setData(data);
        } else {
            map.addSource(AREA_SOURCE_ID, { type: "geojson", data });
        }

        const beforeLayerId = findDrawnShapesLayerId(map);
        for (const layer of AREA_LAYERS) {
            if (map.getLayer(layer.id)) {
                map.moveLayer(layer.id, beforeLayerId);
            } else {
                map.addLayer(layer, beforeLayerId);
            }
        }
    }

    return { showAdvancedQueryAreas };
}

function findDrawnShapesLayerId(map: MaplibreMap): string | undefined {
    return map
        .getStyle()
        .layers.find(
            (layer) =>
                !AREA_LAYER_IDS.includes(layer.id) &&
                (layer.id === BUFFER_LAYER_ID ||
                    layer.id.startsWith(DRAW_LAYER_ID_PREFIX)),
        )?.id;
}
