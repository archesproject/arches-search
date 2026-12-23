import type {
    ComponentNode,
    LabelledConfig,
    ResourceReportConfig,
} from "@/arches_modular_reports/ResourceReport/types.ts";

export const RESOURCE_REPORT_COMPONENT =
    "arches_modular_reports/ResourceReport/ResourceReport" as const;
export const REPORT_TABS_COMPONENT =
    "arches_modular_reports/ResourceReport/components/ReportTabs" as const;

interface ReportConfig {
    components?: ComponentNode[];
}

function isComponentNode(value: unknown): value is ComponentNode {
    return (
        typeof value === "object" &&
        value !== null &&
        typeof (value as ComponentNode).component === "string"
    );
}

// Container components keep their children under different keys
// (components, main, aside, ...), so every list of components counts.
function childNodes(node: ComponentNode): ComponentNode[] {
    const config = (node.config ?? {}) as Record<string, unknown>;
    return Object.values(config).flatMap((value) =>
        Array.isArray(value) ? value.filter(isComponentNode) : [],
    );
}

function findFirst(
    node: ComponentNode,
    componentPath: string,
): ComponentNode | null {
    for (const child of childNodes(node)) {
        if (child.component === componentPath) {
            return child;
        }
        const found = findFirst(child, componentPath);
        if (found) {
            return found;
        }
    }
    return null;
}

// The report's Report tab (its first ReportTabs) as a report of its own, for
// a ResourceReport to render read-only: without the header, the editor, the
// drawer and other workspace tabs, and without tabs only editors see.
// Null when the report is not a ResourceReport or has no ReportTabs.
export function reportTabReport(
    reportConfig: ReportConfig,
): ComponentNode<ResourceReportConfig> | null {
    const resourceReport = (reportConfig.components ?? []).find(
        (node) => node.component === RESOURCE_REPORT_COMPONENT,
    );
    if (!resourceReport) {
        return null;
    }
    const reportTabs = findFirst(
        resourceReport,
        REPORT_TABS_COMPONENT,
    ) as ComponentNode<{ components?: ComponentNode<LabelledConfig>[] }> | null;
    if (!reportTabs) {
        return null;
    }
    const readableTabs = (reportTabs.config.components ?? []).filter(
        (tab) => tab.config?.requires_edit !== true,
    );
    if (readableTabs.length === 0) {
        return null;
    }
    return {
        component: resourceReport.component,
        config: {
            ...(resourceReport.config as ResourceReportConfig),
            components: [
                {
                    component: reportTabs.component,
                    config: { ...reportTabs.config, components: readableTabs },
                },
            ],
        },
    };
}
