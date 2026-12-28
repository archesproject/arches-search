import { ref, watch } from "vue";

import type { Ref } from "vue";

/**
 * The result count of the last search with different criteria, so a summary
 * can say "narrowed from 12". Paging and sorting keep the same criteria and
 * leave it as it was. A new starting point, such as opening a saved search,
 * has nothing to compare with until its first search finishes.
 */
export function useResultCountChange({
    criteriaKey,
    resultCount,
    isSearching,
    startingPointKey,
}: {
    criteriaKey: Readonly<Ref<string>>;
    resultCount: Readonly<Ref<number>>;
    isSearching: Readonly<Ref<boolean>>;
    startingPointKey: Readonly<Ref<string | null>>;
}): { previousResultCount: Ref<number | null> } {
    const previousResultCount = ref<number | null>(null);
    let lastCriteriaKey: string | null = null;
    let lastResultCount: number | null = null;

    watch(startingPointKey, () => {
        lastCriteriaKey = null;
        lastResultCount = null;
        previousResultCount.value = null;
    });

    watch(isSearching, (searching, wasSearching) => {
        if (searching || !wasSearching) {
            return;
        }
        const currentKey = criteriaKey.value;
        if (currentKey !== lastCriteriaKey) {
            previousResultCount.value =
                lastCriteriaKey === null ? null : lastResultCount;
            lastCriteriaKey = currentKey;
        }
        lastResultCount = resultCount.value;
    });

    return { previousResultCount };
}
