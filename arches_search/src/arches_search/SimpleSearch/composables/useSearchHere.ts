import { inject, provide } from "vue";

import type { InjectionKey } from "vue";
import type { Feature, Geometry } from "geojson";

type SearchHere = (geometry: Geometry) => void;

const SEARCH_HERE_KEY: InjectionKey<SearchHere> = Symbol("searchHere");

/**
 * What "Search here" in a search map's popup does with the geometry the user
 * clicked on. A search page or map provides it; the popup asks for it, and
 * shows no link where nothing does.
 */
export function provideSearchHere(searchHere: SearchHere): void {
    provide(SEARCH_HERE_KEY, searchHere);
}

export function useSearchHere(): SearchHere | null {
    return inject(SEARCH_HERE_KEY, null);
}

/**
 * The clicked geometry as features to draw on a map's area filter. Drawing
 * tools take each part of a geometry collection on its own.
 */
export function toAreaFilterFeatures(geometry: Geometry): Feature[] {
    const geometries =
        geometry.type === "GeometryCollection"
            ? geometry.geometries
            : [geometry];
    return geometries.map((partGeometry) => ({
        type: "Feature",
        properties: {},
        geometry: partGeometry,
    }));
}
