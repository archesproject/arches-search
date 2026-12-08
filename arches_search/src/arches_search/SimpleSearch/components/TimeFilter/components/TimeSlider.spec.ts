import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import TimeSlider from "@/arches_search/SimpleSearch/components/TimeFilter/components/TimeSlider.vue";

import type { VueWrapper } from "@vue/test-utils";

const START = new Date(1899, 0, 1);
const END = new Date(2026, 10, 30);
const TOTAL_DAYS = Math.round((END.getTime() - START.getTime()) / 86400000);

function mountSlider(
    props: { showHandleLabels?: boolean; yearOnlyBounds?: boolean } = {},
): VueWrapper<InstanceType<typeof TimeSlider>> {
    return mount(TimeSlider, {
        props: { modelValue: [0, TOTAL_DAYS], bounds: [START, END], ...props },
        global: { stubs: { Slider: true } },
    });
}

function boundLabels(wrapper: VueWrapper): string[] {
    return wrapper.findAll(".time-slider-bound").map((bound) => bound.text());
}

describe("TimeSlider", () => {
    it("labels its limits and both handles by default", () => {
        const wrapper = mountSlider();

        expect(boundLabels(wrapper)).toEqual(["1899", "2026-11-30"]);
        expect(wrapper.find(".time-slider-label-track").exists()).toBe(true);
    });

    it("can leave the handle labels out", () => {
        const wrapper = mountSlider({ showHandleLabels: false });

        expect(wrapper.find(".time-slider-label-track").exists()).toBe(false);
    });

    it("can label its limits with years only", () => {
        const wrapper = mountSlider({ yearOnlyBounds: true });

        expect(boundLabels(wrapper)).toEqual(["1899", "2026"]);
    });
});
