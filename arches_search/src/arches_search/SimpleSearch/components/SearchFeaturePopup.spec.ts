import { defineComponent, h } from "vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import SearchFeaturePopup from "@/arches_search/SimpleSearch/components/SearchFeaturePopup.vue";
import { provideSearchHere } from "@/arches_search/SimpleSearch/composables/useSearchHere.ts";

import type { Geometry } from "geojson";

const CLICKED_GEOMETRY: Geometry = { type: "Point", coordinates: [1, 2] };
const close = vi.fn();
const slotGeometry = vi.hoisted(() => ({ value: null as Geometry | null }));

// The core popup fetches the resource; a stand-in renders only the footer
// slot, with the geometry the real one would have matched.
vi.mock(
    "@/arches_vue_components/components/MapComponent/components/FeaturePopup.vue",
    () => ({
        default: defineComponent({
            name: "FeaturePopupStub",
            setup(_, { slots }) {
                return () =>
                    h(
                        "div",
                        slots["footer-actions"]?.({
                            resourceId: "resource-1",
                            geometry: slotGeometry.value,
                            close,
                        }),
                    );
            },
        }),
    }),
);

function mountPopup(searchHere: ((geometry: Geometry) => void) | null) {
    const Host = defineComponent({
        setup() {
            if (searchHere) {
                provideSearchHere(searchHere);
            }
            return () => h(SearchFeaturePopup, { features: [] });
        },
    });
    return mount(Host);
}

describe("SearchFeaturePopup", () => {
    it("searches with the clicked geometry and closes the popup", async () => {
        slotGeometry.value = CLICKED_GEOMETRY;
        const searchHere = vi.fn();
        const wrapper = mountPopup(searchHere);

        await wrapper
            .find(".search-feature-popup-search-here")
            .trigger("click");

        expect(searchHere).toHaveBeenCalledWith(CLICKED_GEOMETRY);
        expect(close).toHaveBeenCalled();
    });

    it("shows no link until the clicked geometry is known", () => {
        slotGeometry.value = null;
        const wrapper = mountPopup(vi.fn());

        expect(wrapper.find(".search-feature-popup-search-here").exists()).toBe(
            false,
        );
    });

    it("shows no link on a page that does not search here", () => {
        slotGeometry.value = CLICKED_GEOMETRY;
        const wrapper = mountPopup(null);

        expect(wrapper.find(".search-feature-popup-search-here").exists()).toBe(
            false,
        );
    });
});
