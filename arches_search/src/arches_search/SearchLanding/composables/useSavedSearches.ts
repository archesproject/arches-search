import { ref, watchEffect } from "vue";

import {
    deleteSavedSearch,
    getSavedSearches,
} from "@/arches_search/SimpleSearch/api.ts";

import type { Ref } from "vue";
import type { SavedSearch } from "@/arches_search/SimpleSearch/types.ts";

export const MINE_SCOPE = "mine" as const;
export const SHARED_SCOPE = "shared" as const;

export type SavedSearchScope = typeof MINE_SCOPE | typeof SHARED_SCOPE;

export interface SavedSearches {
    searchesByScope: Ref<Record<SavedSearchScope, SavedSearch[]>>;
    isLoading: Ref<boolean>;
    hasLoadError: Ref<boolean>;
    removeSearch: (savedSearchId: string) => Promise<void>;
}

/**
 * Loads the user's own and shared saved searches together, so both counts
 * are known up front and switching between them needs no request.
 */
export function useSavedSearches(): SavedSearches {
    const searchesByScope = ref<Record<SavedSearchScope, SavedSearch[]>>({
        [MINE_SCOPE]: [],
        [SHARED_SCOPE]: [],
    });
    const isLoading = ref(true);
    const hasLoadError = ref(false);

    watchEffect(() => {
        loadSearches();
    });

    async function loadSearches(): Promise<void> {
        isLoading.value = true;
        hasLoadError.value = false;
        try {
            const [mine, shared] = await Promise.all([
                getSavedSearches(MINE_SCOPE),
                getSavedSearches(SHARED_SCOPE),
            ]);
            searchesByScope.value = {
                [MINE_SCOPE]: mine,
                [SHARED_SCOPE]: shared,
            };
        } catch (error) {
            console.error(error);
            hasLoadError.value = true;
        } finally {
            isLoading.value = false;
        }
    }

    /** Deletes one of the user's own searches. Throws if the request fails. */
    async function removeSearch(savedSearchId: string): Promise<void> {
        await deleteSavedSearch(savedSearchId);
        searchesByScope.value = {
            ...searchesByScope.value,
            [MINE_SCOPE]: searchesByScope.value[MINE_SCOPE].filter(
                (search) => search.savedsearchid !== savedSearchId,
            ),
        };
    }

    return { searchesByScope, isLoading, hasLoadError, removeSearch };
}
