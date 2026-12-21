<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";

import Button from "openvue/button";
import Skeleton from "openvue/skeleton";

import DirectRelationshipList from "@/arches_search/RelationshipGraph/components/DirectRelationshipList.vue";
import LoadFailedMessage from "@/arches_search/RelationshipGraph/components/LoadFailedMessage.vue";

import {
    FAILED,
    LOADED,
    LOADING,
} from "@/arches_search/RelationshipGraph/utils/load-status.ts";

import type { PathState } from "@/arches_search/RelationshipGraph/composables/useResourcePath.ts";

const {
    fromTitle,
    toTitle,
    pathState,
    isPathShown,
    isGraphVisible,
    graphResourceCount,
} = defineProps<{
    fromTitle: string;
    toTitle: string;
    pathState: PathState | null;
    isPathShown: boolean;
    isGraphVisible: boolean;
    graphResourceCount: number | null;
}>();

const emit = defineEmits<{
    (event: "toggle-path"): void;
    (event: "show-path"): void;
    (event: "retry"): void;
}>();

const { $gettext, $ngettext } = useGettext();

// The names are set in bold, apart from the rest of the sentence. The whole
// sentence is translated with markers in place of the names, so translators can
// move them, and then split at the markers. No v-html, so no escaping needed.
// Private-use characters, which no translation or resource name will hold
const FROM_TITLE_MARKER = "\uE000" as const;
const TO_TITLE_MARKER = "\uE001" as const;
const TITLE_MARKER_PATTERN = /(\uE000|\uE001)/;

interface HeaderTitleSegment {
    text: string;
    isResourceName: boolean;
}

const headerTitleSegments = computed<HeaderTitleSegment[]>(() => {
    const sentence = $gettext(
        "Distance and paths connecting %{fromTitle} and %{toTitle}:",
        { fromTitle: FROM_TITLE_MARKER, toTitle: TO_TITLE_MARKER },
        true,
    );
    return sentence
        .split(TITLE_MARKER_PATTERN)
        .filter((part) => part !== "")
        .map((part) => {
            if (part === FROM_TITLE_MARKER) {
                return { text: fromTitle, isResourceName: true };
            }
            if (part === TO_TITLE_MARKER) {
                return { text: toTitle, isResourceName: true };
            }
            return { text: part, isResourceName: false };
        });
});

const path = computed(() =>
    pathState?.status === LOADED ? pathState.path : null,
);

const isLoading = computed<boolean>(
    () => pathState === null || pathState.status === LOADING,
);

const hasFailed = computed<boolean>(() => pathState?.status === FAILED);

// The path only counts as shown while there is a graph to draw it in
const isPathDrawn = computed<boolean>(() => isGraphVisible && isPathShown);

const hopsMessage = computed<string>(() => {
    if (!path.value) return "";
    if (path.value.hops !== null) {
        const hops = $ngettext(
            "%{count} hop apart",
            "%{count} hops apart",
            path.value.hops,
            { count: String(path.value.hops) },
        );
        if (path.value.path_count <= 1) {
            return hops;
        }
        const paths = $ngettext(
            "%{count} path",
            "%{count} paths",
            path.value.path_count,
            { count: String(path.value.path_count) },
        );
        return $gettext("%{hops} · %{paths}", { hops, paths }, true);
    }
    if (path.value.limit_reached) {
        return $gettext(
            "The search stopped before it could tell whether they are connected.",
        );
    }
    return $ngettext(
        "Not connected within %{count} hop.",
        "Not connected within %{count} hops.",
        path.value.max_hops,
        { count: String(path.value.max_hops) },
    );
});

const graphResourceCountLabel = computed<string>(() =>
    graphResourceCount === null
        ? ""
        : $ngettext(
              "%{count} resource in the graph",
              "%{count} resources in the graph",
              graphResourceCount,
              { count: String(graphResourceCount) },
          ),
);

const togglePathLabel = computed<string>(() => {
    if (!path.value) {
        return "";
    }
    if (isPathDrawn.value) {
        return $ngettext(
            "Hide the path from the graph",
            "Hide the paths from the graph",
            path.value.path_count,
        );
    }
    return $ngettext(
        "Show the path in the graph",
        "Show the paths in the graph",
        path.value.path_count,
    );
});

// With the graph hidden, the button asks for it with the path drawn
function onPathToggleClick(): void {
    if (isGraphVisible) {
        emit("toggle-path");
    } else {
        emit("show-path");
    }
}
</script>

<template>
    <section class="resource-pair-summary">
        <header class="header">
            <p
                v-if="isGraphVisible && graphResourceCount !== null"
                class="graph-resource-count"
            >
                <i class="pi pi-share-alt" />
                <span>{{ graphResourceCountLabel }}</span>
            </p>
            <div class="title-row">
                <i class="pi pi-arrows-h" />
                <h4 class="title">
                    <template
                        v-for="(segment, index) in headerTitleSegments"
                        :key="index"
                    >
                        <strong
                            v-if="segment.isResourceName"
                            class="resource-name"
                            >{{ segment.text }}</strong
                        ><span v-else>{{ segment.text }}</span>
                    </template>
                </h4>
            </div>
        </header>

        <div
            v-if="isLoading"
            class="loading"
        >
            <Skeleton class="loading-row" />
        </div>

        <LoadFailedMessage
            v-else-if="hasFailed"
            :message="$gettext('How they are related could not be loaded.')"
            @retry="emit('retry')"
        />

        <template v-else-if="path">
            <div class="hops-row">
                <span class="hops">{{ hopsMessage }}</span>
                <Button
                    v-if="path.hops !== null"
                    class="path-toggle"
                    variant="text"
                    size="small"
                    :icon="isPathDrawn ? 'pi pi-eye' : 'pi pi-eye-slash'"
                    :label="togglePathLabel"
                    :aria-pressed="isPathDrawn"
                    @click="onPathToggleClick"
                />
            </div>

            <DirectRelationshipList
                v-if="path.direct_relationships.length > 0"
                :from-title="fromTitle"
                :to-title="toTitle"
                :relationships="path.direct_relationships"
            />
            <p
                v-if="path.paths_truncated && isPathDrawn"
                class="notice"
                role="status"
            >
                {{
                    $gettext(
                        "Only some of the shortest paths are shown, as there are too many to draw.",
                    )
                }}
            </p>
            <p
                v-if="path.direct_relationships_truncated"
                class="notice"
                role="status"
            >
                {{
                    $gettext(
                        "Some direct relationships are not shown because the relationship limit was reached.",
                    )
                }}
            </p>
        </template>
    </section>
</template>

<style scoped>
.resource-pair-summary {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
}

/* The resource count, when there is one, sits above the title */
.resource-pair-summary .header {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding-block-end: 0.6rem;
    border-block-end: 0.125rem solid var(--p-content-border-color);
}

.resource-pair-summary .header .title-row {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    color: var(--p-primary-color);
}

.resource-pair-summary .header .title-row .title {
    margin: 0;
    font-size: 1.4rem;
    font-weight: 500;
    color: var(--arches-search-subdued-title-text);
}

.resource-pair-summary .header .title-row .title .resource-name {
    font-weight: 700;
}

.resource-pair-summary .hops-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem 1rem;
}

.resource-pair-summary .hops-row .hops {
    white-space: nowrap;
    font-size: 1.4rem;
    font-weight: 600;
    color: var(--p-text-color);
}

/* One and a half times a small text button */
.resource-pair-summary .hops-row .path-toggle.p-button {
    flex-shrink: 0;
    font-size: 1.3rem;
}

/* The icon takes its size from the theme, not from the button */
.resource-pair-summary .hops-row .path-toggle.p-button :deep(.p-button-icon) {
    font-size: 1.3rem;
}

.resource-pair-summary .notice {
    margin: 0;
    font-size: 1.2rem;
}

.resource-pair-summary .header .graph-resource-count {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    margin: 0;
    font-size: 1.7rem;
    font-weight: 600;
    color: var(--p-text-color);
}

.resource-pair-summary .header .graph-resource-count .pi {
    color: var(--p-primary-color);
}

.resource-pair-summary .loading .loading-row {
    block-size: 3.6rem;
}
</style>
