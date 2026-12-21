import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import DirectRelationshipList from "@/arches_search/RelationshipGraph/components/DirectRelationshipList.vue";

import type { PathRelationship } from "@/arches_search/RelationshipGraph/types.ts";

function interpolate(text: string, values: Record<string, string> = {}) {
    return text.replace(/%\{(\w+)\}/g, (_match, key: string) => values[key]);
}

vi.mock("vue3-gettext", () => ({
    useGettext: () => ({ $gettext: interpolate }),
}));

function relationships(count: number): PathRelationship[] {
    return Array.from({ length: count }, (_unused, index) => ({
        id: `relationship-${index + 1}`,
        direction: "outgoing",
        relationship_type_id: `type-${index + 1}`,
        relationship_type_label: `type ${index + 1}`,
        is_reversed: false,
    }));
}

function mountList(items: PathRelationship[]) {
    return mount(DirectRelationshipList, {
        props: { fromTitle: "A", toTitle: "B", relationships: items },
    });
}

function shownLabels(wrapper: ReturnType<typeof mountList>): string[] {
    return wrapper
        .findAll(".relationship .relationship-type")
        .map((label) => label.text());
}

enableAutoUnmount(afterEach);

describe("direct relationship list", () => {
    it("shows ten or fewer relationships without a pager", () => {
        const wrapper = mountList(relationships(10));
        expect(shownLabels(wrapper)).toHaveLength(10);
        expect(wrapper.find(".pager").exists()).toBe(false);
    });

    it("shows more than ten a page at a time", async () => {
        const wrapper = mountList(relationships(23));
        expect(shownLabels(wrapper)).toHaveLength(10);
        expect(wrapper.find(".range").text()).toBe("1–10 of 23");
        expect(wrapper.find(".previous").attributes("disabled")).toBeDefined();

        await wrapper.find(".next").trigger("click");
        expect(shownLabels(wrapper)[0]).toBe("type 11");
        expect(wrapper.find(".range").text()).toBe("11–20 of 23");

        await wrapper.find(".next").trigger("click");
        expect(shownLabels(wrapper)).toEqual(["type 21", "type 22", "type 23"]);
        expect(wrapper.find(".range").text()).toBe("21–23 of 23");
        expect(wrapper.find(".next").attributes("disabled")).toBeDefined();

        await wrapper.find(".previous").trigger("click");
        expect(wrapper.find(".range").text()).toBe("11–20 of 23");
    });

    it("starts again at the first page for new relationships", async () => {
        const wrapper = mountList(relationships(23));
        await wrapper.find(".next").trigger("click");
        await wrapper.setProps({ relationships: relationships(15) });
        expect(wrapper.find(".range").text()).toBe("1–10 of 15");
    });

    it("words a relationship with no inverse from the second resource", () => {
        const items = relationships(2);
        items[1].is_reversed = true;
        const sentences = mountList(items)
            .findAll(".relationship")
            .map((item) => item.text().replace(/\s+/g, " "));
        expect(sentences).toEqual(["A type 1 B", "B type 2 A"]);
    });
});
