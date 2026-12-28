import { ref, watch } from "vue";

import { fetchLocationSummary } from "@/arches_search/SimpleSearch/api.ts";
import {
    LOCATION_SUMMARY_IDLE,
    LOCATION_SUMMARY_LOADED,
    LOCATION_SUMMARY_LOADING,
    LOCATION_SUMMARY_UNAVAILABLE,
} from "@/arches_search/SimpleSearch/types.ts";

import type { Ref } from "vue";
import type {
    LocationSummary,
    LocationSummaryStatus,
} from "@/arches_search/SimpleSearch/types.ts";

/**
 * The location summary of a results map's context: how many matches have a
 * location, and the box around them. It is fetched only when load() is
 * called, so a page asks for it while something showing it is on screen, and
 * nothing else waits for it. Each context is asked about once.
 */
export function useLocationSummary(contextId: Readonly<Ref<string | null>>): {
    summary: Ref<LocationSummary | null>;
    status: Ref<LocationSummaryStatus>;
    load: () => Promise<void>;
} {
    const summary = ref<LocationSummary | null>(null);
    const status = ref<LocationSummaryStatus>(LOCATION_SUMMARY_IDLE);
    // The context the summary in hand, or on its way, belongs to
    let requestedContextId: string | null = null;

    // A new context starts with nothing, unless load() has already been
    // called for it (watchers on the same change may run in either order)
    watch(contextId, (newContextId) => {
        if (newContextId !== null && newContextId === requestedContextId) {
            return;
        }
        summary.value = null;
        status.value = LOCATION_SUMMARY_IDLE;
        requestedContextId = null;
    });

    async function load(): Promise<void> {
        const currentContextId = contextId.value;
        if (
            currentContextId === null ||
            currentContextId === requestedContextId
        ) {
            return;
        }
        requestedContextId = currentContextId;
        summary.value = null;
        status.value = LOCATION_SUMMARY_LOADING;
        let loadedSummary: LocationSummary | null;
        try {
            loadedSummary = await fetchLocationSummary(currentContextId);
        } catch {
            loadedSummary = null;
        }
        // A newer search has replaced these results meanwhile
        if (contextId.value !== currentContextId) {
            return;
        }
        summary.value = loadedSummary;
        status.value =
            loadedSummary === null
                ? LOCATION_SUMMARY_UNAVAILABLE
                : LOCATION_SUMMARY_LOADED;
    }

    return { summary, status, load };
}
