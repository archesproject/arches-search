import { computed, watch } from "vue";

import { useResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";
import {
    SEARCH_RESULTS_SOURCE,
    SEARCH_RESULTS_SOURCE_LAYER,
} from "@/arches_search/SimpleSearch/types.ts";

import type { ShallowRef } from "vue";
import type {
    AllPaintProperties,
    ExpressionSpecification,
    Map as MaplibreMap,
    MapMouseEvent,
} from "maplibre-gl";
import type MapComponent from "@/arches_vue_components/components/MapComponent/MapComponent.vue";
import type {
    LayerDefinition,
    MapLayer,
} from "@/arches_vue_components/components/MapComponent/types.ts";

const HOVER_FEATURE_STATE = "hover";
const IS_HOVERED: ExpressionSpecification = [
    "boolean",
    ["feature-state", HOVER_FEATURE_STATE],
    false,
];
// A hovered result grows rather than having another shape drawn over it: a
// line or polygon outline gets wider and a point's dot gets bigger. Each
// starts from the layer's own value, or the style's default.
const HOVER_GROWTH_BY_LAYER_TYPE: Record<
    string,
    {
        property: keyof AllPaintProperties;
        defaultValue: number;
        increase: number;
    }
> = {
    line: { property: "line-width", defaultValue: 1, increase: 2.5 },
    circle: { property: "circle-radius", defaultValue: 5, increase: 2.5 },
};
const ZOOM_CURVE_OPERATORS = ["interpolate", "step"];

export function useResultsMapHover(
    mapComponentRef: Readonly<
        ShallowRef<InstanceType<typeof MapComponent> | null>
    >,
): {
    addResultsHoverLayers: () => void;
    listenForResultsHover: () => void;
} {
    const resultsMapSelection = useResultsMapSelection();

    const ringedResourceId = computed<string | null>(() => {
        const currentlyHoveredResourceId =
            resultsMapSelection?.hoveredResourceId.value ?? null;
        if (
            currentlyHoveredResourceId ===
            resultsMapSelection?.selectedResourceId.value
        ) {
            return null;
        }
        return currentlyHoveredResourceId;
    });

    const resultsOverlay = computed<MapLayer | null>(
        () =>
            mapComponentRef.value?.context.overlays.value.find((overlay) =>
                overlay.layerdefinitions.some(
                    (layerDefinition) =>
                        layerDefinition.source === SEARCH_RESULTS_SOURCE,
                ),
            ) ?? null,
    );

    watch(ringedResourceId, (currentResourceId, previousResourceId) => {
        setResourceHoverState(previousResourceId, false);
        setResourceHoverState(currentResourceId, true);
    });
    // Any overlay turned on, off or reordered makes the map component redraw
    // every overlay's layers from their definitions, hover growth and all, so
    // it is put back once that is done
    watch(
        () => mapComponentRef.value?.context.overlays.value,
        addResultsHoverLayers,
        { deep: true, flush: "post" },
    );

    function addResultsHoverLayers(): void {
        const map = mapComponentRef.value?.map;
        if (!map || !map.getSource(SEARCH_RESULTS_SOURCE)) {
            return;
        }

        // From the overlay's definitions, not the map, so running again after
        // the overlays are redrawn does not grow the hover twice
        for (const layerDefinition of resultsOverlay.value?.layerdefinitions ??
            []) {
            growOnHover(map, layerDefinition);
        }
    }

    function growOnHover(
        map: MaplibreMap,
        layerDefinition: LayerDefinition,
    ): void {
        const growth = HOVER_GROWTH_BY_LAYER_TYPE[layerDefinition.type];
        if (!growth || !map.getLayer(layerDefinition.id)) {
            return;
        }

        const baseValue =
            layerDefinition.paint?.[growth.property] ?? growth.defaultValue;
        map.setPaintProperty(
            layerDefinition.id,
            growth.property,
            addOnHover(baseValue, growth.increase),
        );
    }

    function listenForResultsHover(): void {
        const map = mapComponentRef.value?.map;
        if (!map) {
            return;
        }

        map.on("mousemove", onMapMouseMove);
        map.on("mouseout", onMapMouseOut);
    }

    function onMapMouseMove(event: MapMouseEvent): void {
        if (!resultsMapSelection) {
            return;
        }

        const renderedResultLayerIds = (
            resultsOverlay.value?.layerdefinitions ?? []
        )
            .map((layerDefinition) => layerDefinition.id)
            .filter((layerId) => event.target.getLayer(layerId) !== undefined);

        if (renderedResultLayerIds.length === 0) {
            resultsMapSelection.hoveredResourceId.value = null;
            return;
        }

        const [featureUnderPointer] = event.target.queryRenderedFeatures(
            event.point,
            { layers: renderedResultLayerIds },
        );
        if (
            featureUnderPointer === undefined ||
            mapComponentRef.value?.context.isFeatureClickBlockedByDrawing(
                event.point,
            ) === true
        ) {
            resultsMapSelection.hoveredResourceId.value = null;
            return;
        }
        resultsMapSelection.hoveredResourceId.value =
            featureUnderPointer.properties.resourceinstanceid ?? null;
    }

    function onMapMouseOut(): void {
        if (resultsMapSelection) {
            resultsMapSelection.hoveredResourceId.value = null;
        }
    }

    function setResourceHoverState(
        resourceId: string | null,
        isHovered: boolean,
    ): void {
        const map = mapComponentRef.value?.map;
        if (resourceId === null || !map?.getSource(SEARCH_RESULTS_SOURCE)) {
            return;
        }

        map.setFeatureState(
            {
                source: SEARCH_RESULTS_SOURCE,
                sourceLayer: SEARCH_RESULTS_SOURCE_LAYER,
                id: resourceId,
            },
            { [HOVER_FEATURE_STATE]: isHovered },
        );
    }

    return { addResultsHoverLayers, listenForResultsHover };
}

// A zoom curve has to stay the outermost expression, so the hover is added to
// each of its stops instead
function addOnHover(value: unknown, increase: number): ExpressionSpecification {
    if (Array.isArray(value) && ZOOM_CURVE_OPERATORS.includes(value[0])) {
        const firstOutputIndex = value[0] === "interpolate" ? 4 : 2;
        return value.map((part, index) =>
            index >= firstOutputIndex && (index - firstOutputIndex) % 2 === 0
                ? addOnHover(part, increase)
                : part,
        ) as ExpressionSpecification;
    }
    return [
        "+",
        value as ExpressionSpecification,
        ["case", IS_HOVERED, increase, 0],
    ];
}
