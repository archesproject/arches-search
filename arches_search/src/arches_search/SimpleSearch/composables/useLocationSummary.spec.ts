import { flushPromises } from "@vue/test-utils";
import { nextTick, ref } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchLocationSummary } from "@/arches_search/SimpleSearch/api.ts";
import { useLocationSummary } from "@/arches_search/SimpleSearch/composables/useLocationSummary.ts";

import type { LocationSummary } from "@/arches_search/SimpleSearch/types.ts";

vi.mock("@/arches_search/SimpleSearch/api.ts", () => ({
    fetchLocationSummary: vi.fn(),
}));

const SUMMARY: LocationSummary = {
    located_count: 2,
    bounds: [-120, 35, -115, 40],
};

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((settle) => {
        resolve = settle;
    });
    return { promise, resolve };
}

describe("useLocationSummary", () => {
    beforeEach(() => {
        vi.mocked(fetchLocationSummary).mockReset();
    });

    it("asks for nothing until load is called", async () => {
        const contextId = ref<string | null>("first");
        const { status } = useLocationSummary(contextId);
        await flushPromises();

        expect(fetchLocationSummary).not.toHaveBeenCalled();
        expect(status.value).toBe("idle");
    });

    it("loads the summary of the current context once", async () => {
        vi.mocked(fetchLocationSummary).mockResolvedValue(SUMMARY);
        const { summary, status, load } = useLocationSummary(ref("first"));

        await load();
        await load();

        expect(fetchLocationSummary).toHaveBeenCalledTimes(1);
        expect(fetchLocationSummary).toHaveBeenCalledWith("first");
        expect(summary.value).toEqual(SUMMARY);
        expect(status.value).toBe("loaded");
    });

    it("is loading while the request is out", async () => {
        const reply = deferred<LocationSummary | null>();
        vi.mocked(fetchLocationSummary).mockReturnValue(reply.promise);
        const { status, load } = useLocationSummary(ref("first"));

        const loading = load();
        expect(status.value).toBe("loading");
        reply.resolve(SUMMARY);
        await loading;

        expect(status.value).toBe("loaded");
    });

    it("is unavailable when the server gave up or the request failed", async () => {
        vi.mocked(fetchLocationSummary).mockResolvedValueOnce(null);
        const gaveUp = useLocationSummary(ref("first"));
        await gaveUp.load();

        vi.mocked(fetchLocationSummary).mockRejectedValueOnce(
            new Error("offline"),
        );
        const failed = useLocationSummary(ref("second"));
        await failed.load();

        expect(gaveUp.status.value).toBe("unavailable");
        expect(failed.status.value).toBe("unavailable");
        expect(failed.summary.value).toBeNull();
    });

    it("starts over for a new context", async () => {
        vi.mocked(fetchLocationSummary).mockResolvedValue(SUMMARY);
        const contextId = ref<string | null>("first");
        const { summary, status, load } = useLocationSummary(contextId);
        await load();

        contextId.value = "second";
        await nextTick();

        expect(summary.value).toBeNull();
        expect(status.value).toBe("idle");
        await load();
        expect(fetchLocationSummary).toHaveBeenLastCalledWith("second");
    });

    it("drops a reply for a context that has been replaced", async () => {
        const reply = deferred<LocationSummary | null>();
        vi.mocked(fetchLocationSummary).mockReturnValue(reply.promise);
        const contextId = ref<string | null>("first");
        const { summary, status, load } = useLocationSummary(contextId);

        const loading = load();
        contextId.value = "second";
        await nextTick();
        reply.resolve(SUMMARY);
        await loading;

        expect(summary.value).toBeNull();
        expect(status.value).toBe("idle");
    });

    it("keeps a load already started for a new context", async () => {
        const reply = deferred<LocationSummary | null>();
        vi.mocked(fetchLocationSummary).mockReturnValue(reply.promise);
        const contextId = ref<string | null>("first");
        const { status, load } = useLocationSummary(contextId);

        contextId.value = "second";
        const loading = load();
        await nextTick();

        expect(status.value).toBe("loading");
        reply.resolve(SUMMARY);
        await loading;
        expect(status.value).toBe("loaded");
        expect(fetchLocationSummary).toHaveBeenCalledTimes(1);
    });

    it("asks for nothing without a context", async () => {
        const { status, load } = useLocationSummary(ref(null));

        await load();

        expect(fetchLocationSummary).not.toHaveBeenCalled();
        expect(status.value).toBe("idle");
    });
});
