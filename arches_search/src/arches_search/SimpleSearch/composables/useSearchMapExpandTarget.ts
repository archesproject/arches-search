import { inject, provide } from "vue";

import { mapExpandTargetKey } from "@/arches_vue_components/components/MapComponent/constants.ts";

import type { InjectionKey, ShallowRef } from "vue";

type ExpandTarget = Readonly<ShallowRef<HTMLElement | null>>;

const SEARCH_MAP_EXPAND_TARGET_KEY: InjectionKey<ExpandTarget> = Symbol(
    "searchMapExpandTarget",
);

/**
 * Where a search map goes when it is expanded. A search page provides it under
 * a key of its own, and each of its maps opts in with offerSearchMapExpand, so
 * maps it doesn't own, such as those in reports, keep to their own space.
 */
export function provideSearchMapExpandTarget(target: ExpandTarget): void {
    provide(SEARCH_MAP_EXPAND_TARGET_KEY, target);
}

/** Lets the MapComponent below the caller offer Expand map. */
export function offerSearchMapExpand(): void {
    const expandTarget = inject(SEARCH_MAP_EXPAND_TARGET_KEY, null);
    if (expandTarget) {
        provide(mapExpandTargetKey, expandTarget);
    }
}
