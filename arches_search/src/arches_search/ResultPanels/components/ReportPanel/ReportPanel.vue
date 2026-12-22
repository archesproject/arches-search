<script setup lang="ts">
import { computed, provide, ref, watchEffect } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Message from "openvue/message";
import Skeleton from "openvue/skeleton";

import ResourceReport from "@/arches_modular_reports/ResourceReport/ResourceReport.vue";
import SidePanelHeader from "@/arches_search/SimpleSearch/components/SidePanelHeader.vue";

import { generateArchesURL } from "@/arches_vue_components/application";
import { fetchReportConfig } from "@/arches_modular_reports/ModularReport/api.ts";
import { reportTabReport } from "@/arches_search/ResultPanels/components/ReportPanel/report-tab.ts";

import type {
    ComponentNode,
    ResourceReportConfig,
} from "@/arches_modular_reports/ResourceReport/types.ts";
import type { ResultPanelTarget } from "@/arches_search/ResultPanels/result-panels.ts";

const CLOSE_EVENT = "close" as const;
const DEFAULT_REPORT_CONFIG_SLUG = "default";
const REPORT_PANEL_ICON = "pi pi-file";

const { target } = defineProps<{
    target: ResultPanelTarget;
}>();

const emit = defineEmits<{
    (event: typeof CLOSE_EVENT): void;
}>();

// ResourceReport reads the graph from its ModularReport, which is not here.
// The panel is created afresh for each result, so the value never changes.
provide("graphSlug", target.graphSlug);

const { $gettext } = useGettext();

const reportNode = ref<ComponentNode<ResourceReportConfig> | null>(null);
const isLoading = ref(true);
const loadError = ref<Error | null>(null);

const fullReportLink = computed<string>(() =>
    generateArchesURL("arches:resource_report", {
        resourceid: target.resourceInstanceId,
    }),
);

watchEffect(async () => {
    isLoading.value = true;
    loadError.value = null;
    try {
        const reportConfig = await fetchReportConfig(
            target.resourceInstanceId,
            DEFAULT_REPORT_CONFIG_SLUG,
        );
        reportNode.value = reportTabReport(reportConfig);
    } catch (error) {
        loadError.value = error as Error;
    } finally {
        isLoading.value = false;
    }
});
</script>

<template>
    <section
        class="report-panel"
        :aria-label="$gettext('Report: %{name}', { name: target.displayName })"
    >
        <SidePanelHeader
            :title="target.displayName"
            :icon="REPORT_PANEL_ICON"
            @close="emit(CLOSE_EVENT)"
        >
            <template #actions>
                <Button
                    as="a"
                    class="report-panel-full-report-link"
                    icon="pi pi-external-link"
                    target="_blank"
                    :href="fullReportLink"
                    :label="$gettext('Full report')"
                    :text="true"
                />
            </template>
        </SidePanelHeader>

        <div class="report-panel-body">
            <div
                v-if="isLoading"
                class="report-panel-loading"
            >
                <Skeleton height="4rem" />
                <Skeleton height="24rem" />
            </div>
            <Message
                v-else-if="loadError"
                class="report-panel-message"
                severity="error"
            >
                <span>
                    {{
                        $gettext(
                            "Unable to load this report: %{message}",
                            { message: loadError.message },
                            true,
                        )
                    }}
                </span>
            </Message>
            <Message
                v-else-if="!reportNode"
                class="report-panel-message"
                severity="info"
            >
                <span>
                    {{
                        $gettext(
                            "This report can't be shown here. Open the full report instead.",
                        )
                    }}
                </span>
            </Message>
            <ResourceReport
                v-else
                :component="reportNode"
                :resource-instance-id="target.resourceInstanceId"
            />
        </div>
    </section>
</template>

<style scoped>
.report-panel {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    min-block-size: 0;
}

.report-panel .report-panel-body {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-block-size: 0;
    overflow-y: auto;
    padding: 1.2rem 1.6rem;
}

.report-panel .report-panel-loading {
    display: flex;
    flex-direction: column;
    gap: 1.2rem;
}

.report-panel .report-panel-full-report-link {
    padding: 0.6rem 1.2rem;
    font-size: 1.2rem;
    font-weight: 500;
    color: var(--arches-search-sec-btn-text);
    border-radius: 0.4rem;
    white-space: nowrap;
}

.report-panel .report-panel-full-report-link:not(:disabled):hover {
    background: var(--arches-search-sec-btn-hover-bg);
    color: var(--p-text-color);
}
</style>
