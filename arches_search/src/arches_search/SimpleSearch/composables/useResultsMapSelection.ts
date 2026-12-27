import { inject, provide, ref, shallowRef } from "vue";

import { fetchResourceDescriptor } from "@/arches_vue_components/components/MapComponent/api.ts";

import type { InjectionKey, Ref, ShallowRef } from "vue";
import type { ResourceDescriptor } from "@/arches_vue_components/components/MapComponent/types.ts";

const MAX_CACHED_DESCRIPTORS = 25;

export interface ResultsMapFocusRequest {
    resourceId: string;
}

export interface ResultsMapSelection {
    hoveredResourceId: Ref<string | null>;
    selectedResourceId: Ref<string | null>;
    pinnedResourceId: Ref<string | null>;
    focusRequest: ShallowRef<ResultsMapFocusRequest | null>;
    showOnMap: (resourceId: string) => void;
    loadResourceDescriptor: (resourceId: string) => Promise<ResourceDescriptor>;
    unpin: () => void;
    clear: () => void;
}

const RESULTS_MAP_SELECTION_KEY: InjectionKey<ResultsMapSelection> = Symbol(
    "resultsMapSelection",
);

export function provideResultsMapSelection({
    openMap,
}: {
    openMap: () => void;
}): ResultsMapSelection {
    const hoveredResourceId = ref<string | null>(null);
    const selectedResourceId = ref<string | null>(null);
    const pinnedResourceId = ref<string | null>(null);
    const focusRequest = shallowRef<ResultsMapFocusRequest | null>(null);
    const descriptorRequests = new Map<string, Promise<ResourceDescriptor>>();

    function showOnMap(resourceId: string): void {
        selectedResourceId.value = resourceId;
        focusRequest.value = { resourceId };
        openMap();
    }

    // Shared by "Show on map" and its hover prefetch, so a click usually
    // finds the result's geometry already loaded or on its way
    function loadResourceDescriptor(
        resourceId: string,
    ): Promise<ResourceDescriptor> {
        const existingRequest = descriptorRequests.get(resourceId);
        if (existingRequest) {
            return existingRequest;
        }

        if (descriptorRequests.size >= MAX_CACHED_DESCRIPTORS) {
            const oldestResourceId = descriptorRequests.keys().next().value;
            if (oldestResourceId !== undefined) {
                descriptorRequests.delete(oldestResourceId);
            }
        }

        const request = fetchResourceDescriptor(
            resourceId,
            new AbortController().signal,
        );
        descriptorRequests.set(resourceId, request);
        request.catch(() => {
            if (descriptorRequests.get(resourceId) === request) {
                descriptorRequests.delete(resourceId);
            }
        });
        return request;
    }

    function unpin(): void {
        if (selectedResourceId.value === pinnedResourceId.value) {
            selectedResourceId.value = null;
        }
        pinnedResourceId.value = null;
    }

    // Once the map is put away, no result is selected on it, and locations
    // are fetched afresh next time in case a resource was edited meanwhile
    function clear(): void {
        focusRequest.value = null;
        descriptorRequests.clear();
        unpin();
        selectedResourceId.value = null;
    }

    const resultsMapSelection: ResultsMapSelection = {
        hoveredResourceId,
        selectedResourceId,
        pinnedResourceId,
        focusRequest,
        showOnMap,
        loadResourceDescriptor,
        unpin,
        clear,
    };
    provide(RESULTS_MAP_SELECTION_KEY, resultsMapSelection);
    return resultsMapSelection;
}

export function useResultsMapSelection(): ResultsMapSelection | null {
    return inject(RESULTS_MAP_SELECTION_KEY, null);
}
