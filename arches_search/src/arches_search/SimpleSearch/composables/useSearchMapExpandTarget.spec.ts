import { h, inject, shallowRef } from "vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

import { mapExpandTargetKey } from "@/arches_vue_components/components/MapComponent/constants.ts";
import {
    offerSearchMapExpand,
    provideSearchMapExpandTarget,
} from "@/arches_search/SimpleSearch/composables/useSearchMapExpandTarget.ts";

import type { ShallowRef } from "vue";

type ExpandTarget = Readonly<ShallowRef<HTMLElement | null>>;

// What a MapComponent below a search map would inject
function readMapExpandTarget({
    pageProvidesTarget,
    mapOffersExpand,
}: {
    pageProvidesTarget: boolean;
    mapOffersExpand: boolean;
}): { pageTarget: ExpandTarget; mapTarget: ExpandTarget | null } {
    const pageTarget = shallowRef<HTMLElement | null>(null);
    let mapTarget: ExpandTarget | null = null;

    function MapStub(): null {
        mapTarget = inject(mapExpandTargetKey, null);
        return null;
    }
    mount({
        setup() {
            if (pageProvidesTarget) {
                provideSearchMapExpandTarget(pageTarget);
            }
            return () =>
                h({
                    setup() {
                        if (mapOffersExpand) {
                            offerSearchMapExpand();
                        }
                        return () => h(MapStub);
                    },
                });
        },
    });
    return { pageTarget, mapTarget };
}

describe("search map expand target", () => {
    it("gives a search map that offers Expand map the page's target", () => {
        const { pageTarget, mapTarget } = readMapExpandTarget({
            pageProvidesTarget: true,
            mapOffersExpand: true,
        });
        expect(mapTarget).toBe(pageTarget);
    });

    it("leaves a map that doesn't offer it, such as one in a report, alone", () => {
        const { mapTarget } = readMapExpandTarget({
            pageProvidesTarget: true,
            mapOffersExpand: false,
        });
        expect(mapTarget).toBeNull();
    });

    it("offers nothing on a page without a target", () => {
        const { mapTarget } = readMapExpandTarget({
            pageProvidesTarget: false,
            mapOffersExpand: true,
        });
        expect(mapTarget).toBeNull();
    });
});
