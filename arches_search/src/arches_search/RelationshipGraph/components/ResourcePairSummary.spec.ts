import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import ResourcePairSummary from "@/arches_search/RelationshipGraph/components/ResourcePairSummary.vue";
import { LOADED } from "@/arches_search/RelationshipGraph/utils/load-status.ts";

import type { RelationshipPath } from "@/arches_search/RelationshipGraph/types.ts";

function interpolate(text: string, values: Record<string, string> = {}) {
    return text.replace(/%\{(\w+)\}/g, (_match, key: string) => values[key]);
}

vi.mock("vue3-gettext", () => ({
    useGettext: () => ({
        $gettext: interpolate,
        $ngettext: (
            singular: string,
            plural: string,
            count: number,
            values: Record<string, string>,
        ) => interpolate(count === 1 ? singular : plural, values),
    }),
}));

function path(overrides: Partial<RelationshipPath> = {}): RelationshipPath {
    return {
        from_resource_id: "a",
        to_resource_id: "b",
        direct_relationships: [],
        direct_relationships_truncated: false,
        hops: 2,
        path_count: 1,
        relationship_ids: ["x", "y"],
        paths_truncated: false,
        max_hops: 6,
        limit_reached: false,
        ...overrides,
    };
}

function mountSummary(
    pathOverrides: Partial<RelationshipPath> = {},
    {
        isGraphVisible = true,
        isPathShown = false,
        graphResourceCount = null as number | null,
    } = {},
) {
    return mount(ResourcePairSummary, {
        props: {
            fromTitle: "A",
            toTitle: "B",
            pathState: { status: LOADED, path: path(pathOverrides) },
            isPathShown,
            isGraphVisible,
            graphResourceCount,
        },
    });
}

enableAutoUnmount(afterEach);

describe("resource pair summary", () => {
    it("names both resources in the header", () => {
        const wrapper = mountSummary();
        expect(wrapper.find(".header .title").text()).toBe(
            "Distance and paths connecting A and B:",
        );
    });

    it("sets only the resource names in bold", () => {
        const wrapper = mountSummary();
        const names = wrapper
            .findAll(".header .title .resource-name")
            .map((name) => name.text());
        expect(names).toEqual(["A", "B"]);
    });

    it("speaks of one path when there is one", () => {
        const wrapper = mountSummary();
        expect(wrapper.find(".hops").text()).toBe("2 hops apart");
        expect(wrapper.find(".path-toggle").text()).toBe(
            "Show the path in the graph",
        );
    });

    it("counts the shortest paths when there are several", () => {
        const wrapper = mountSummary({ path_count: 3 });
        expect(wrapper.find(".hops").text()).toBe("2 hops apart · 3 paths");
        expect(wrapper.find(".path-toggle").text()).toBe(
            "Show the paths in the graph",
        );
        expect(wrapper.find('[role="status"]').exists()).toBe(false);
    });

    it("says only some paths are drawn, while they are drawn", () => {
        const truncated = { path_count: 400, paths_truncated: true };
        expect(
            mountSummary(truncated, { isPathShown: true })
                .find('[role="status"]')
                .text(),
        ).toContain("Only some of the shortest paths are shown");
        for (const shown of [
            { isPathShown: false },
            { isPathShown: true, isGraphVisible: false },
        ]) {
            expect(
                mountSummary(truncated, shown).find('[role="status"]').exists(),
            ).toBe(false);
        }
    });

    it("offers to show the paths while the graph is hidden", async () => {
        const wrapper = mountSummary(
            { path_count: 3 },
            { isGraphVisible: false, isPathShown: true },
        );
        expect(wrapper.find(".hops").text()).toBe("2 hops apart · 3 paths");
        const toggle = wrapper.find(".path-toggle");
        expect(toggle.text()).toBe("Show the paths in the graph");
        expect(toggle.attributes("aria-pressed")).toBe("false");

        await toggle.trigger("click");
        expect(wrapper.emitted("show-path")).toHaveLength(1);
        expect(wrapper.emitted("toggle-path")).toBeUndefined();
    });

    it("toggles the path while the graph is showing", async () => {
        const wrapper = mountSummary({}, { isPathShown: true });
        const toggle = wrapper.find(".path-toggle");
        expect(toggle.text()).toBe("Hide the path from the graph");

        await toggle.trigger("click");
        expect(wrapper.emitted("toggle-path")).toHaveLength(1);
        expect(wrapper.emitted("show-path")).toBeUndefined();
    });

    it("counts the resources in the graph while it is showing", () => {
        expect(
            mountSummary({}, { graphResourceCount: 7 })
                .find(".graph-resource-count")
                .text(),
        ).toBe("7 resources in the graph");
        for (const options of [
            { graphResourceCount: null },
            { graphResourceCount: 7, isGraphVisible: false },
        ]) {
            expect(
                mountSummary({}, options)
                    .find(".graph-resource-count")
                    .exists(),
            ).toBe(false);
        }
    });

    it("words a relationship with no inverse from the second resource", () => {
        const wrapper = mountSummary({
            hops: 1,
            direct_relationships: [
                {
                    id: "forward",
                    direction: "outgoing",
                    relationship_type_id: "made",
                    relationship_type_label: "made",
                    is_reversed: false,
                },
                {
                    id: "fallback",
                    direction: "incoming",
                    relationship_type_id: "created",
                    relationship_type_label: "created",
                    is_reversed: true,
                },
            ],
        });
        const sentences = wrapper
            .findAll(".relationship")
            .map((item) => item.text().replace(/\s+/g, " "));
        expect(sentences).toEqual(["A made B", "B created A"]);
    });

    it("offers no path toggle when the resources are not connected", () => {
        const wrapper = mountSummary({ hops: null }, { isGraphVisible: false });
        expect(wrapper.find(".path-toggle").exists()).toBe(false);
    });
});
