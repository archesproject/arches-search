import type { ShallowRef } from "vue";
import type { MapLayerMouseEvent } from "maplibre-gl";
import type MapComponent from "@/arches_vue_components/components/MapComponent/MapComponent.vue";

const RESULTS_DENSITY_LAYER_ID = "arches-search-results-density";
const DENSITY_ZOOM_STEP = 2;

export function useResultsMapDensity(
    mapComponentRef: ShallowRef<InstanceType<typeof MapComponent> | null>,
): { listenForDensityClicks(): void } {
    function listenForDensityClicks(): void {
        mapComponentRef.value?.map?.on(
            "click",
            RESULTS_DENSITY_LAYER_ID,
            zoomIntoCell,
        );
    }

    function zoomIntoCell(event: MapLayerMouseEvent): void {
        if (
            mapComponentRef.value?.context?.isFeatureClickBlockedByDrawing(
                event.point,
            )
        ) {
            return;
        }
        event.target.easeTo({
            center: event.lngLat,
            zoom: event.target.getZoom() + DENSITY_ZOOM_STEP,
        });
    }

    return { listenForDensityClicks };
}
