import { onScopeDispose, readonly, ref, watch } from "vue";

import type { Ref, WatchSource } from "vue";

// How long work must run before a loading cue appears, so quick searches do
// not flash one
export const LOADING_CUE_DELAY_MILLISECONDS = 250;

/**
 * Follows a flag, but turns on only once it has stayed on for the delay. It
 * turns off as soon as the flag does.
 */
export function useDelayedFlag(
    source: WatchSource<boolean>,
    delayMilliseconds = LOADING_CUE_DELAY_MILLISECONDS,
): Readonly<Ref<boolean>> {
    const isOn = ref(false);
    let timer: ReturnType<typeof setTimeout> | null = null;

    function clearTimer(): void {
        if (timer !== null) {
            clearTimeout(timer);
            timer = null;
        }
    }

    watch(
        source,
        function followSource(isSourceOn: boolean): void {
            if (!isSourceOn) {
                clearTimer();
                isOn.value = false;
                return;
            }
            if (timer === null && !isOn.value) {
                timer = setTimeout(function turnOn(): void {
                    timer = null;
                    isOn.value = true;
                }, delayMilliseconds);
            }
        },
        { immediate: true },
    );

    onScopeDispose(clearTimer);

    return readonly(isOn);
}
