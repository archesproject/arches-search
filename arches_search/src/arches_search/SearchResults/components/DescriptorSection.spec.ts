import { computed, defineComponent, h, ref } from "vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import DescriptorSection from "@/arches_search/SearchResults/components/DescriptorSection.vue";

const RESOURCE_ID = "resource-1";
const VIEW_REPORT_LABEL = "View Report";

vi.mock("arches", () => ({ default: { activeLanguage: "en" } }));

vi.mock("@/arches_vue_components/application", () => ({
    generateArchesURL: (
        routeName: string,
        params: { resourceid: string },
    ): string => `/${routeName}/${params.resourceid}`,
}));

vi.mock("openvue/button", () => ({
    default: {
        name: "ButtonStub",
        inheritAttrs: false,
        props: {
            as: { type: String, default: "button" },
            label: { type: String, default: "" },
            href: { type: String, default: undefined },
        },
        emits: ["click"],
        template: `<component
            :is="as"
            :class="$attrs.class"
            :href="href"
            :aria-pressed="$attrs['aria-pressed']"
            @click="$emit('click')"
        >{{ label }}</component>`,
    },
}));

vi.mock("openvue/tag", () => ({
    default: { name: "TagStub", template: "<span />" },
}));

function mountSection(): ReturnType<typeof mount> {
    const provides: Record<string, unknown> = {
        resourceInstanceId: RESOURCE_ID,
        descriptorData: computed(() => ({
            descriptors: {
                en: {
                    name: "Iron Pyrite",
                    description: "",
                    map_popup: "",
                },
            },
            graph_id: "graph",
            has_geometry: false,
            lifecycle_state_id: null,
        })),
        lifecycleState: ref(null),
    };
    const Host = defineComponent({
        setup() {
            return () =>
                h(DescriptorSection, {
                    component: { component: "DescriptorSection", config: {} },
                });
        },
    });
    return mount(Host, {
        global: {
            provide: provides,
            mocks: { $gettext: (text: string): string => text },
        },
    });
}

function viewReportAction(wrapper: ReturnType<typeof mount>) {
    const action = wrapper
        .findAll(".descriptor-section-view-report-action")
        .find((candidate) => candidate.text() === VIEW_REPORT_LABEL);
    if (!action) {
        throw new Error("View Report action not found");
    }
    return action;
}

describe("DescriptorSection actions", () => {
    it("no longer offers Show more", () => {
        expect(mountSection().text()).not.toContain("Show more");
    });

    it("links View Report to the report in a new tab", () => {
        const action = viewReportAction(mountSection());
        expect(action.element.tagName).toBe("A");
        expect(action.attributes("href")).toBe(
            `/arches:resource_report/${RESOURCE_ID}`,
        );
    });
});
