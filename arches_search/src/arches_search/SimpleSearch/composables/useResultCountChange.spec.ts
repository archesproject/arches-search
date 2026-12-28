import { nextTick, ref } from "vue";
import { describe, expect, it } from "vitest";

import { useResultCountChange } from "@/arches_search/SimpleSearch/composables/useResultCountChange.ts";

function setup() {
    const criteriaKey = ref("pyrite");
    const resultCount = ref(0);
    const isSearching = ref(false);
    const startingPointKey = ref<string | null>(null);
    const { previousResultCount } = useResultCountChange({
        criteriaKey,
        resultCount,
        isSearching,
        startingPointKey,
    });

    async function finishSearch(key: string, count: number): Promise<void> {
        isSearching.value = true;
        await nextTick();
        criteriaKey.value = key;
        resultCount.value = count;
        isSearching.value = false;
        await nextTick();
    }

    return { previousResultCount, startingPointKey, finishSearch };
}

describe("useResultCountChange", () => {
    it("has nothing to compare with after the first search", async () => {
        const { previousResultCount, finishSearch } = setup();

        await finishSearch("pyrite", 12);

        expect(previousResultCount.value).toBeNull();
    });

    it("keeps the count of the search before the criteria changed", async () => {
        const { previousResultCount, finishSearch } = setup();

        await finishSearch("pyrite", 12);
        await finishSearch("pyrite + area", 4);

        expect(previousResultCount.value).toBe(12);
    });

    it("keeps it through another page of the same search", async () => {
        const { previousResultCount, finishSearch } = setup();

        await finishSearch("pyrite", 12);
        await finishSearch("pyrite + area", 4);
        await finishSearch("pyrite + area", 4);

        expect(previousResultCount.value).toBe(12);
    });

    it("starts over when a new starting point opens", async () => {
        const { previousResultCount, startingPointKey, finishSearch } = setup();

        await finishSearch("pyrite", 12);
        await finishSearch("pyrite + area", 4);
        startingPointKey.value = "Mineral samples";
        await nextTick();
        await finishSearch("mineral", 22);

        expect(previousResultCount.value).toBeNull();
    });
});
