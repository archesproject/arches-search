import { inject, provide } from "vue";

import type { InjectionKey, ShallowRef } from "vue";

type ExpandTarget = Readonly<ShallowRef<HTMLElement | null>>;

const SPATIAL_FILTER_EXPAND_TARGET_KEY: InjectionKey<ExpandTarget> = Symbol(
    "spatialFilterExpandTarget",
);

/**
 * Where a map that draws a spatial filter goes when expanded. Advanced Search
 * provides it under a key of its own, so only those maps offer Expand map:
 * the results map and the maps in reports keep to their own space.
 */
export function provideSpatialFilterExpandTarget(target: ExpandTarget): void {
    provide(SPATIAL_FILTER_EXPAND_TARGET_KEY, target);
}

export function useSpatialFilterExpandTarget(): ExpandTarget | null {
    return inject(SPATIAL_FILTER_EXPAND_TARGET_KEY, null);
}
