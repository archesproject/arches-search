import { computed, defineComponent, h, ref } from "vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import DescriptorSection from "@/arches_search/SearchResults/components/DescriptorSection.vue";
import {
    REPORT_PANEL_ID,
    RESULT_PANELS_KEY,
} from "@/arches_search/ResultPanels/result-panels.ts";

import type { Ref } from "vue";
import type {
    OpenResultPanel,
    ResultPanels,
    ResultPanelTarget,
} from "@/arches_search/ResultPanels/result-panels.ts";

const RESOURCE_ID = "resource-1";
const OTHER_RESOURCE_ID = "resource-2";
const GRAPH_SLUG = "physical_thing";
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

interface ResultPanelsStub extends ResultPanels {
    openPanel: Ref<OpenResultPanel | null>;
}

function resultPanelsStub(hasReportPanel = true): ResultPanelsStub {
    const openPanel = ref<OpenResultPanel | null>(null);
    return {
        openPanel,
        hasPanel: (panelId: string): boolean =>
            hasReportPanel && panelId === REPORT_PANEL_ID,
        open: vi.fn(
            (panelId: string, target: ResultPanelTarget | null = null) => {
                openPanel.value = { panelId, target };
            },
        ),
        close: vi.fn(() => {
            openPanel.value = null;
        }),
    };
}

function mountSection({
    resultPanels = null,
    graphSlug = GRAPH_SLUG,
}: {
    resultPanels?: ResultPanels | null;
    graphSlug?: string | null;
} = {}): ReturnType<typeof mount> {
    const provides: Record<string | symbol, unknown> = {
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
        searchResultGraphSlug: computed(() => graphSlug),
    };
    if (resultPanels) {
        provides[RESULT_PANELS_KEY as symbol] = resultPanels;
    }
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
        const wrapper = mountSection({ resultPanels: resultPanelsStub() });
        expect(wrapper.text()).not.toContain("Show more");
    });

    it("links View Report to the report in a new tab without a panel host", () => {
        const action = viewReportAction(mountSection());
        expect(action.element.tagName).toBe("A");
        expect(action.attributes("href")).toBe(
            `/arches:resource_report/${RESOURCE_ID}`,
        );
    });

    it("links View Report to a new tab while the model is unknown", () => {
        const action = viewReportAction(
            mountSection({
                resultPanels: resultPanelsStub(),
                graphSlug: null,
            }),
        );
        expect(action.element.tagName).toBe("A");
    });

    it("links View Report to a new tab when the host has no report panel", () => {
        const action = viewReportAction(
            mountSection({ resultPanels: resultPanelsStub(false) }),
        );
        expect(action.element.tagName).toBe("A");
    });

    it("opens the report panel for its resource", async () => {
        const resultPanels = resultPanelsStub();
        const wrapper = mountSection({ resultPanels });
        const action = viewReportAction(wrapper);
        expect(action.element.tagName).toBe("BUTTON");
        expect(action.attributes("aria-pressed")).toBe("false");

        await action.trigger("click");

        expect(resultPanels.open).toHaveBeenCalledWith(REPORT_PANEL_ID, {
            resourceInstanceId: RESOURCE_ID,
            graphSlug: GRAPH_SLUG,
            displayName: "Iron Pyrite",
        });
        expect(viewReportAction(wrapper).attributes("aria-pressed")).toBe(
            "true",
        );
    });

    it("closes the report panel when pressed again", async () => {
        const resultPanels = resultPanelsStub();
        const wrapper = mountSection({ resultPanels });
        await viewReportAction(wrapper).trigger("click");
        await viewReportAction(wrapper).trigger("click");

        expect(resultPanels.close).toHaveBeenCalledTimes(1);
        expect(viewReportAction(wrapper).attributes("aria-pressed")).toBe(
            "false",
        );
    });

    it("is not pressed while another result's report is open", () => {
        const resultPanels = resultPanelsStub();
        resultPanels.openPanel.value = {
            panelId: REPORT_PANEL_ID,
            target: {
                resourceInstanceId: OTHER_RESOURCE_ID,
                graphSlug: GRAPH_SLUG,
                displayName: "Other",
            },
        };
        const action = viewReportAction(mountSection({ resultPanels }));
        expect(action.attributes("aria-pressed")).toBe("false");
    });
});

describe("DescriptorSection selected tag", () => {
    it("is hidden when nothing is open for this result", () => {
        const wrapper = mountSection({ resultPanels: resultPanelsStub() });
        expect(wrapper.find(".descriptor-section-selected-tag").exists()).toBe(
            false,
        );
    });

    it("shows after View Report opens this result's report", async () => {
        const wrapper = mountSection({ resultPanels: resultPanelsStub() });
        await viewReportAction(wrapper).trigger("click");
        expect(wrapper.find(".descriptor-section-selected-tag").exists()).toBe(
            true,
        );
    });

    it("is hidden while another result's report is open", () => {
        const resultPanels = resultPanelsStub();
        resultPanels.openPanel.value = {
            panelId: REPORT_PANEL_ID,
            target: {
                resourceInstanceId: OTHER_RESOURCE_ID,
                graphSlug: GRAPH_SLUG,
                displayName: "Other",
            },
        };
        const wrapper = mountSection({ resultPanels });
        expect(wrapper.find(".descriptor-section-selected-tag").exists()).toBe(
            false,
        );
    });
});
