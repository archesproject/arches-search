import { describe, expect, it } from "vitest";

import {
    REPORT_TABS_COMPONENT,
    RESOURCE_REPORT_COMPONENT,
    reportTabReport,
} from "@/arches_search/ResultPanels/components/ReportPanel/report-tab.ts";

import type { ComponentNode } from "@/arches_modular_reports/ResourceReport/types.ts";

const OVERVIEW_TAB = {
    component: "arches_modular_reports/ResourceReport/components/ReportStack",
    config: { label: { en: "Overview" }, components: [] },
};
const EDITOR_ONLY_TAB = {
    component: "arches_modular_reports/ResourceReport/components/DataBrowser",
    config: { label: { en: "Data" }, requires_edit: true },
};
const REPORT_TABS = {
    component: REPORT_TABS_COMPONENT,
    config: { components: [OVERVIEW_TAB, EDITOR_ONLY_TAB] },
};

// The shape of a generated report: the Report tab is a SplitPane in
// WorkspaceTabs, with its ReportTabs under `main` beside the editor.
function reportConfigWith(reportTabs: ComponentNode | null): {
    components: ComponentNode[];
} {
    const main = reportTabs ? [reportTabs] : [];
    return {
        components: [
            {
                component: RESOURCE_REPORT_COMPONENT,
                config: {
                    components: [
                        {
                            component:
                                "arches_modular_reports/ResourceReport/components/WorkspaceTabs",
                            config: {
                                components: [
                                    {
                                        component:
                                            "arches_modular_reports/ResourceReport/components/ReportHeader",
                                        config: {},
                                    },
                                    {
                                        component:
                                            "arches_modular_reports/ResourceReport/components/SplitPane",
                                        config: {
                                            label: { en: "Report" },
                                            main,
                                            aside: [
                                                {
                                                    component:
                                                        "arches_modular_reports/ResourceReport/components/EditorPanel/EditorPanel",
                                                    config: {},
                                                },
                                            ],
                                        },
                                    },
                                ],
                            },
                        },
                    ],
                },
            },
        ],
    };
}

describe("reportTabReport", () => {
    it("keeps only the Report tab's ReportTabs, without editor-only tabs", () => {
        expect(reportTabReport(reportConfigWith(REPORT_TABS))).toEqual({
            component: RESOURCE_REPORT_COMPONENT,
            config: {
                components: [
                    {
                        component: REPORT_TABS_COMPONENT,
                        config: { components: [OVERVIEW_TAB] },
                    },
                ],
            },
        });
    });

    it("is null for a report without ReportTabs", () => {
        expect(reportTabReport(reportConfigWith(null))).toBeNull();
    });

    it("is null when every tab is for editors", () => {
        const editorOnly = {
            component: REPORT_TABS_COMPONENT,
            config: { components: [EDITOR_ONLY_TAB] },
        };
        expect(reportTabReport(reportConfigWith(editorOnly))).toBeNull();
    });

    it("is null for a report that is not a ResourceReport", () => {
        expect(
            reportTabReport({
                components: [
                    {
                        component:
                            "arches_modular_reports/ModularReport/components/DataSection",
                        config: {},
                    },
                ],
            }),
        ).toBeNull();
    });
});
