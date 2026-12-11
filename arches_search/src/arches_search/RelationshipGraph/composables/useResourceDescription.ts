import { ref, toValue, watch } from "vue";

import arches from "arches";

import { fetchResourceDescriptors } from "@/arches_search/SearchResults/api.ts";

import type { MaybeRefOrGetter } from "vue";

// What Arches sends in place of a description its template had nothing for
const MISSING_DESCRIPTION = "undefined";

// The description a resource's model configures for it, in the active
// language.
export function useResourceDescription(resourceId: MaybeRefOrGetter<string>) {
    const description = ref("");
    const isLoading = ref(false);
    const hasFailed = ref(false);

    let latestRequestId = 0;

    watch(
        () => toValue(resourceId),
        (id) => void loadDescription(id),
        { immediate: true },
    );

    async function loadDescription(id: string): Promise<void> {
        const requestId = ++latestRequestId;
        description.value = "";
        hasFailed.value = false;
        isLoading.value = true;
        try {
            const descriptors = await fetchResourceDescriptors([id]);
            if (requestId !== latestRequestId) return;
            description.value = cleanDescription(
                descriptors[id]?.descriptors?.[arches.activeLanguage]
                    ?.description,
            );
        } catch {
            if (requestId === latestRequestId) hasFailed.value = true;
        } finally {
            if (requestId === latestRequestId) isLoading.value = false;
        }
    }

    return { description, isLoading, hasFailed };
}

// No description at all, or Arches' stand-in for one, comes back empty
function cleanDescription(description: string | null | undefined): string {
    const trimmed = description?.trim() ?? "";
    return trimmed.toLowerCase() === MISSING_DESCRIPTION ? "" : trimmed;
}
