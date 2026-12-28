<script setup lang="ts">
import { computed, useTemplateRef } from "vue";

import MapComponent from "@/arches_vue_components/components/MapComponent/MapComponent.vue";
import MapToolsPanel from "@/arches_vue_components/components/MapComponent/components/MapToolsPanel/MapToolsPanel.vue";
import SearchFeaturePopup from "@/arches_search/SimpleSearch/components/SearchFeaturePopup.vue";

import { useDefaultMapInteractionTools } from "@/arches_vue_components/components/MapComponent/composables/useDefaultMapInteractionTools.ts";
import { isFeatureCollection } from "@/arches_search/AdvancedSearch/utils/query-builder.ts";
import { offerSearchMapExpand } from "@/arches_search/SimpleSearch/composables/useSearchMapExpandTarget.ts";
import {
    provideSearchHere,
    toAreaFilterFeatures,
} from "@/arches_search/SimpleSearch/composables/useSearchHere.ts";

import { OPERAND_TYPE_LITERAL } from "@/arches_search/AdvancedSearch/types.ts";

import type { FeatureCollection, Geometry } from "geojson";
import type { LiteralClause } from "@/arches_search/AdvancedSearch/types.ts";

const UPDATE_CLAUSE_EVENT = "update:clause" as const;

const { clause } = defineProps<{
    clause: LiteralClause;
}>();

const emit = defineEmits<{
    (event: typeof UPDATE_CLAUSE_EVENT, updatedClause: LiteralClause): void;
}>();

// Room to see the area being drawn
offerSearchMapExpand();
// "Search here" in a popup adds the clicked geometry to the area
provideSearchHere(addToArea);

const mapComponentRef =
    useTemplateRef<InstanceType<typeof MapComponent>>("mapComponent");
const mapToolsTool = useDefaultMapInteractionTools().find(
    (tool) => tool.component === MapToolsPanel,
);

const drawnArea = computed<FeatureCollection | null>(() => {
    const operandValue = clause.operands[0]?.value;
    if (isFeatureCollection(operandValue)) {
        return operandValue;
    }
    return null;
});

function onMapReady(): void {
    if (mapToolsTool) {
        mapComponentRef.value?.openPanel(mapToolsTool.name);
    }
    if (drawnArea.value && drawnArea.value.features.length > 0) {
        mapComponentRef.value?.context?.addFeatures(drawnArea.value.features);
    }
}

function addToArea(geometry: Geometry): void {
    const mapComponent = mapComponentRef.value;
    mapComponent?.context.addFeatures(toAreaFilterFeatures(geometry));
    if (mapToolsTool && mapComponent?.activeToolName !== mapToolsTool.name) {
        mapComponent?.openPanel(mapToolsTool.name);
    }
}

function onMapUpdate(updatedValue: FeatureCollection): void {
    if (updatedValue.features.length === 0) {
        emit(UPDATE_CLAUSE_EVENT, { ...clause, operands: [] });
        return;
    }
    emit(UPDATE_CLAUSE_EVENT, {
        ...clause,
        operands: [{ type: OPERAND_TYPE_LITERAL, value: updatedValue }],
    });
}
</script>

<template>
    <div class="map-operand-editor">
        <MapComponent
            ref="mapComponent"
            :value="drawnArea"
            :feature-popup-component="SearchFeaturePopup"
            :open-popups-inside-drawn-shapes="true"
            @update:value="onMapUpdate"
            @ready="onMapReady"
        />
    </div>
</template>

<style scoped>
.map-operand-editor {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-block-size: 0;
}

/* Map Tools buffer controls come from core's GeometryRow; restyle them for
   search only. The units dropdown renders its options inside itself
   (append-to="self"), so these reach the option list too. */
.map-operand-editor :deep(.geometry-buffer-distance .p-inputnumber-input),
.map-operand-editor :deep(.geometry-buffer-units) {
    border-radius: 0.2rem;
}

.map-operand-editor :deep(.geometry-buffer-units .p-select-option) {
    font-size: 1.2rem;
}
</style>
