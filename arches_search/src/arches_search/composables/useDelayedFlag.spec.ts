import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";

import { useDelayedFlag } from "@/arches_search/composables/useDelayedFlag.ts";

describe("useDelayedFlag", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("turns on only after the source stays on for the delay", async () => {
        const source = ref(false);
        const scope = effectScope();
        const isOn = scope.run(() => useDelayedFlag(source, 200))!;

        source.value = true;
        await nextTick();
        vi.advanceTimersByTime(199);
        expect(isOn.value).toBe(false);

        vi.advanceTimersByTime(1);
        expect(isOn.value).toBe(true);
        scope.stop();
    });

    it("never turns on when the source turns off within the delay", async () => {
        const source = ref(false);
        const scope = effectScope();
        const isOn = scope.run(() => useDelayedFlag(source, 200))!;

        source.value = true;
        await nextTick();
        vi.advanceTimersByTime(100);
        source.value = false;
        await nextTick();
        vi.advanceTimersByTime(500);

        expect(isOn.value).toBe(false);
        scope.stop();
    });

    it("turns off as soon as the source does", async () => {
        const source = ref(true);
        const scope = effectScope();
        const isOn = scope.run(() => useDelayedFlag(source, 200))!;
        vi.advanceTimersByTime(200);
        expect(isOn.value).toBe(true);

        source.value = false;
        await nextTick();

        expect(isOn.value).toBe(false);
        scope.stop();
    });
});
