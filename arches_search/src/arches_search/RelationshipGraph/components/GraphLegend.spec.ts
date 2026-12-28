import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import GraphLegend from "@/arches_search/RelationshipGraph/components/GraphLegend.vue";
import {
    MAX_SIZE_RELATED_COUNT,
    nodeSize,
} from "@/arches_search/RelationshipGraph/utils/graph-elements.ts";

function interpolate(text: string, values: Record<string, string> = {}) {
    return text.replace(/%\{(\w+)\}/g, (_match, key: string) => values[key]);
}

vi.mock("vue3-gettext", () => ({
    useGettext: () => ({ $gettext: interpolate }),
}));

describe("graph legend", () => {
    it("labels the samples up to where nodes stop growing", () => {
        const counts = mount(GraphLegend)
            .findAll(".count")
            .map((count) => count.text());
        expect(counts).toEqual(["0", "10", `${MAX_SIZE_RELATED_COUNT}+`]);
    });

    it("stops growing nodes at the count it names", () => {
        expect(nodeSize(MAX_SIZE_RELATED_COUNT)).toBe(nodeSize(10_000));
        expect(nodeSize(MAX_SIZE_RELATED_COUNT - 1)).toBeLessThan(
            nodeSize(MAX_SIZE_RELATED_COUNT),
        );
    });

    it("draws the samples smallest to largest", () => {
        const sizes = mount(GraphLegend)
            .findAll(".circle")
            .map((circle) =>
                parseFloat(
                    /inline-size:\s*([\d.]+)rem/.exec(
                        circle.attributes("style") ?? "",
                    )?.[1] ?? "0",
                ),
            );
        expect(sizes).toHaveLength(3);
        expect(sizes[0]).toBeLessThan(sizes[1]);
        expect(sizes[1]).toBeLessThan(sizes[2]);
    });
});
