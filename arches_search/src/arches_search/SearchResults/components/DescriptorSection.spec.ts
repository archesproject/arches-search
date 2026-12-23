import { computed, defineComponent, h, nextTick, ref } from "vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import DescriptorSection from "@/arches_search/SearchResults/components/DescriptorSection.vue";
import {
    REPORT_PANEL_ID,
    RESULT_PANELS_KEY,
} from "@/arches_search/ResultPanels/result-panels.ts";
import { provideRelatedResourceIds } from "@/arches_search/SimpleSearch/composables/useRelatedResourceIds.ts";
import { provideResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";

import type { Ref } from "vue";
import type {
    OpenResultPanel,
    ResultPanels,
    ResultPanelTarget,
} from "@/arches_search/ResultPanels/result-panels.ts";
import type { ResultsMapSelection } from "@/arches_search/SimpleSearch/composables/useResultsMapSelection.ts";

const RESOURCE_ID = "resource-1";
const OTHER_RESOURCE_ID = "resource-2";
const GRAPH_SLUG = "physical_thing";
const VIEW_REPORT_LABEL = "View Report";
const SHOW_ON_MAP_LABEL = "Show on map";
const RELATED_LABEL = "Related";
const ACTIVE_ACTION_CLASS = "descriptor-section-action-active";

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
    onMapSelection = null,
    relatedResourceIds = null,
}: {
    resultPanels?: ResultPanels | null;
    graphSlug?: string | null;
    onMapSelection?: ((selection: ResultsMapSelection) => void) | null;
    relatedResourceIds?: Ref<string[]> | null;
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
            has_geometry: onMapSelection !== null,
            lifecycle_state_id: null,
        })),
        lifecycleState: ref(null),
        searchResultGraphSlug: computed(() => graphSlug),
    };
    if (resultPanels) {
        provides[RESULT_PANELS_KEY as symbol] = resultPanels;
    }
    if (relatedResourceIds) {
        provides.viewRelatedResource = (resource: { id: string }): void => {
            relatedResourceIds.value = [
                ...relatedResourceIds.value,
                resource.id,
            ];
        };
    }
    const Host = defineComponent({
        setup() {
            if (onMapSelection) {
                onMapSelection(
                    provideResultsMapSelection({ openMap: vi.fn() }),
                );
            }
            if (relatedResourceIds) {
                provideRelatedResourceIds(
                    computed(() => relatedResourceIds.value),
                );
            }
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

function showOnMapAction(wrapper: ReturnType<typeof mount>) {
    const action = wrapper.find(".descriptor-section-show-on-map-action");
    if (!action.exists() || action.text() !== SHOW_ON_MAP_LABEL) {
        throw new Error("Show on map action not found");
    }
    return action;
}

describe("DescriptorSection Show on map action", () => {
    it("is not active before it is clicked", () => {
        const wrapper = mountSection({ onMapSelection: vi.fn() });
        expect(showOnMapAction(wrapper).classes()).not.toContain(
            ACTIVE_ACTION_CLASS,
        );
    });

    it("is active once this result is selected on the map", async () => {
        const wrapper = mountSection({ onMapSelection: vi.fn() });
        await showOnMapAction(wrapper).trigger("click");
        expect(showOnMapAction(wrapper).classes()).toContain(
            ACTIVE_ACTION_CLASS,
        );
    });

    it("is not active while another result is selected on the map", () => {
        const wrapper = mountSection({
            onMapSelection: (selection) => {
                selection.selectedResourceId.value = OTHER_RESOURCE_ID;
            },
        });
        expect(showOnMapAction(wrapper).classes()).not.toContain(
            ACTIVE_ACTION_CLASS,
        );
    });

    it("stops being active when the map selection is cleared", async () => {
        let mapSelection: ResultsMapSelection | null = null;
        const wrapper = mountSection({
            onMapSelection: (selection) => {
                mapSelection = selection;
            },
        });
        await showOnMapAction(wrapper).trigger("click");
        (mapSelection as ResultsMapSelection | null)?.clear();
        await nextTick();
        expect(showOnMapAction(wrapper).classes()).not.toContain(
            ACTIVE_ACTION_CLASS,
        );
    });
});

function relatedAction(wrapper: ReturnType<typeof mount>) {
    const action = wrapper.find(".descriptor-section-related-action");
    if (!action.exists() || action.text() !== RELATED_LABEL) {
        throw new Error("Related action not found");
    }
    return action;
}

describe("DescriptorSection Related action", () => {
    it("is not active before it is clicked", () => {
        const wrapper = mountSection({ relatedResourceIds: ref([]) });
        expect(relatedAction(wrapper).classes()).not.toContain(
            ACTIVE_ACTION_CLASS,
        );
    });

    it("is active once this result is in the related resources panel", async () => {
        const wrapper = mountSection({ relatedResourceIds: ref([]) });
        await relatedAction(wrapper).trigger("click");
        expect(relatedAction(wrapper).classes()).toContain(ACTIVE_ACTION_CLASS);
    });

    it("is not active when only other results are in the panel", () => {
        const wrapper = mountSection({
            relatedResourceIds: ref([OTHER_RESOURCE_ID]),
        });
        expect(relatedAction(wrapper).classes()).not.toContain(
            ACTIVE_ACTION_CLASS,
        );
    });

    it("stops being active when the result leaves the panel", async () => {
        const relatedResourceIds = ref<string[]>([RESOURCE_ID]);
        const wrapper = mountSection({ relatedResourceIds });
        expect(relatedAction(wrapper).classes()).toContain(ACTIVE_ACTION_CLASS);
        relatedResourceIds.value = [];
        await nextTick();
        expect(relatedAction(wrapper).classes()).not.toContain(
            ACTIVE_ACTION_CLASS,
        );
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
