import { inject, provide } from "vue";

import type { ComputedRef, InjectionKey } from "vue";

const RELATED_RESOURCE_IDS_KEY: InjectionKey<ComputedRef<string[]>> =
    Symbol("relatedResourceIds");

// The resources shown in the related resources panel, so a result can tell
// whether its Related action is in effect.
export function provideRelatedResourceIds(
    relatedResourceIds: ComputedRef<string[]>,
): void {
    provide(RELATED_RESOURCE_IDS_KEY, relatedResourceIds);
}

export function useRelatedResourceIds(): ComputedRef<string[]> | null {
    return inject(RELATED_RESOURCE_IDS_KEY, null);
}
