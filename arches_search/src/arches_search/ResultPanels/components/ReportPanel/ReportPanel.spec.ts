import { defineComponent, h, inject } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ReportPanel from "@/arches_search/ResultPanels/components/ReportPanel/ReportPanel.vue";
import { fetchReportConfig } from "@/arches_modular_reports/ModularReport/api.ts";
import {
    REPORT_TABS_COMPONENT,
    RESOURCE_REPORT_COMPONENT,
} from "@/arches_search/ResultPanels/components/ReportPanel/report-tab.ts";

const TARGET = {
    resourceInstanceId: "resource-1",
    graphSlug: "physical_thing",
    displayName: "Iron Pyrite",
};

vi.mock("@/arches_modular_reports/ModularReport/api.ts", () => ({
    fetchReportConfig: vi.fn(),
}));

vi.mock("@/arches_vue_components/application", () => ({
    generateArchesURL: (
        routeName: string,
        params: { resourceid: string },
    ): string => `/${routeName}/${params.resourceid}`,
}));

// Records what the real report would be given, and the graph it reads
vi.mock("@/arches_modular_reports/ResourceReport/ResourceReport.vue", () => ({
    default: defineComponent({
        name: "ResourceReportStub",
        props: {
            component: { type: Object, required: true },
            resourceInstanceId: { type: String, required: true },
        },
        setup(props) {
            const graphSlug = inject("graphSlug");
            return () =>
                h("div", {
                    class: "resource-report-stub",
                    "data-graph-slug": graphSlug,
                    "data-resource-id": props.resourceInstanceId,
                    "data-component": JSON.stringify(props.component),
                });
        },
    }),
}));

vi.mock("openvue/button", () => ({
    default: {
        name: "ButtonStub",
        props: {
            as: { type: String, default: "button" },
            label: { type: String, default: "" },
            href: { type: String, default: undefined },
        },
        emits: ["click"],
        template: `<component :is="as" :href="href" @click="$emit('click')">{{ label }}</component>`,
    },
}));

vi.mock("openvue/message", () => ({
    default: {
        name: "MessageStub",
        props: { severity: { type: String, default: "" } },
        template: `<div class="message-stub" :data-severity="severity"><slot /></div>`,
    },
}));

vi.mock("openvue/skeleton", () => ({
    default: {
        name: "SkeletonStub",
        template: "<div class='skeleton-stub' />",
    },
}));

const REPORT_TABS = {
    component: REPORT_TABS_COMPONENT,
    config: {
        components: [
            {
                component:
                    "arches_modular_reports/ResourceReport/components/ReportStack",
                config: { label: { en: "Overview" } },
            },
        ],
    },
};

function mountPanel(): ReturnType<typeof mount> {
    return mount(ReportPanel, {
        props: { target: TARGET },
        global: {
            mocks: {
                $gettext: (
                    text: string,
                    values?: Record<string, string>,
                ): string =>
                    text.replace(
                        /%\{(\w+)\}/g,
                        (_match, key: string) => values?.[key] ?? "",
                    ),
            },
        },
    });
}

describe("ReportPanel", () => {
    beforeEach(() => {
        vi.mocked(fetchReportConfig).mockReset();
    });

    it("shows the result's name, a full report link and a loading state", () => {
        vi.mocked(fetchReportConfig).mockReturnValue(new Promise(() => {}));
        const wrapper = mountPanel();

        expect(wrapper.find(".side-panel-header").text()).toContain(
            TARGET.displayName,
        );
        expect(
            wrapper.find(".report-panel-full-report-link").attributes("href"),
        ).toBe("/arches:resource_report/resource-1");
        expect(wrapper.find(".skeleton-stub").exists()).toBe(true);
        expect(fetchReportConfig).toHaveBeenCalledWith("resource-1", "default");
    });

    it("renders only the Report tab, for the result's graph", async () => {
        vi.mocked(fetchReportConfig).mockResolvedValue({
            components: [
                {
                    component: RESOURCE_REPORT_COMPONENT,
                    config: { components: [REPORT_TABS] },
                },
            ],
        });
        const wrapper = mountPanel();
        await flushPromises();

        const report = wrapper.find(".resource-report-stub");
        expect(report.attributes("data-graph-slug")).toBe("physical_thing");
        expect(report.attributes("data-resource-id")).toBe("resource-1");
        expect(JSON.parse(report.attributes("data-component")!)).toEqual({
            component: RESOURCE_REPORT_COMPONENT,
            config: { components: [REPORT_TABS] },
        });
    });

    it("explains when the report has no Report tab to show", async () => {
        vi.mocked(fetchReportConfig).mockResolvedValue({ components: [] });
        const wrapper = mountPanel();
        await flushPromises();

        expect(wrapper.find(".resource-report-stub").exists()).toBe(false);
        expect(wrapper.find(".message-stub").attributes("data-severity")).toBe(
            "info",
        );
    });

    it("reports a failure to load", async () => {
        vi.mocked(fetchReportConfig).mockRejectedValue(new Error("Forbidden"));
        const wrapper = mountPanel();
        await flushPromises();

        const message = wrapper.find(".message-stub");
        expect(message.attributes("data-severity")).toBe("error");
        expect(message.text()).toContain("Forbidden");
    });

    it("asks to close from the header's Close button", async () => {
        vi.mocked(fetchReportConfig).mockReturnValue(new Promise(() => {}));
        const wrapper = mountPanel();
        const closeButton = wrapper
            .findAll("button")
            .find((button) => button.text() === "Close");
        await closeButton!.trigger("click");
        expect(wrapper.emitted("close")).toHaveLength(1);
    });
});
