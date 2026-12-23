import { computed, ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ModelRelationshipsPanel from "@/arches_search/AdvancedSearch/components/ModelRelationshipsPanel/ModelRelationshipsPanel.vue";

import type { ModelRelationshipDiagram } from "@/arches_search/AdvancedSearch/utils/model-relationships.ts";

const ITEM_ID = "item-graph";
const PERSON_ID = "person-graph";

const mocks = vi.hoisted(() => ({
    addRelatedGroup: vi.fn(),
    root: { value: { id: "root-group" } as { id: string } | null },
}));

vi.mock("vue3-gettext", () => {
    function fill(text: string, values: Record<string, string> = {}): string {
        return text.replace(
            /%\{(\w+)\}/g,
            (_, key: string) => values[key] ?? "",
        );
    }
    return {
        useGettext: () => ({
            $gettext: fill,
            $ngettext: (
                singular: string,
                plural: string,
                count: number,
                values: Record<string, string>,
            ) => fill(count === 1 ? singular : plural, values),
        }),
    };
});

vi.mock(
    "@/arches_search/AdvancedSearch/composables/useModelRelationships.ts",
    () => ({
        useModelRelationships: () => ({
            diagram: ref(DIAGRAM),
            isLoading: ref(false),
            hasFailed: ref(false),
            reload: vi.fn(),
        }),
    }),
);

vi.mock(
    "@/arches_search/AdvancedSearch/composables/useQueryBuilder.ts",
    () => ({
        useQueryBuilder: () => ({
            root: computed(() => mocks.root.value),
            addRelatedGroup: mocks.addRelatedGroup,
        }),
    }),
);

vi.mock(
    "@/arches_search/RelationshipGraph/components/CytoscapeCanvas.vue",
    () => ({ default: { name: "CytoscapeCanvasStub", template: "<div />" } }),
);

vi.mock(
    "@/arches_search/RelationshipGraph/components/GraphControls.vue",
    () => ({ default: { name: "GraphControlsStub", template: "<div />" } }),
);

vi.mock(
    "@/arches_search/RelationshipGraph/composables/useFullscreen.ts",
    () => ({
        useFullscreen: () => ({
            isFullscreen: ref(false),
            isSupported: ref(false),
            toggle: vi.fn(),
        }),
    }),
);

vi.mock(
    "@/arches_search/RelationshipGraph/composables/useGraphColors.ts",
    () => ({
        useGraphColors: () => ({ colorFor: () => "var(--p-primary-color)" }),
    }),
);

vi.mock("openvue/button", () => ({
    default: {
        name: "ButtonStub",
        props: { label: { type: String, default: "" } },
        emits: ["click"],
        template:
            "<button type='button' @click=\"$emit('click', $event)\">{{ label }}</button>",
    },
}));

vi.mock("openvue/skeleton", () => ({
    default: { name: "SkeletonStub", template: "<span />" },
}));

function field(
    nodeId: string,
    label: string,
    nodeGraphSlug: string,
    isInverse = false,
) {
    return {
        nodeId,
        label,
        nodeGraphSlug,
        nodeAlias: `${nodeId}_alias`,
        isInverse,
    };
}

function node(id: string, name: string, isSeed: boolean) {
    return {
        id,
        name,
        model: { id, name, color: null, icon: null },
        is_seed: isSeed,
        related_count: 1,
        on_path: false,
    };
}

const DIAGRAM: ModelRelationshipDiagram = {
    nodes: [node(ITEM_ID, "Item", true), node(PERSON_ID, "Person", false)],
    edges: [],
    links: [
        {
            id: `out:${PERSON_ID}`,
            sourceGraphId: ITEM_ID,
            targetGraphId: PERSON_ID,
            isOutgoing: true,
            relatedGraphId: PERSON_ID,
            relatedGraphSlug: "person",
            fields: [
                field("collector", "Collector", "item"),
                field("donor", "Donor", "item"),
                field("owner", "Owner", "item"),
                field("maker", "Maker", "item"),
            ],
        },
        {
            id: `in:${PERSON_ID}`,
            sourceGraphId: PERSON_ID,
            targetGraphId: ITEM_ID,
            isOutgoing: false,
            relatedGraphId: PERSON_ID,
            relatedGraphSlug: "person",
            fields: [field("works", "Works", "person", true)],
        },
        {
            id: `in:${ITEM_ID}`,
            sourceGraphId: ITEM_ID,
            targetGraphId: ITEM_ID,
            isOutgoing: false,
            relatedGraphId: ITEM_ID,
            relatedGraphSlug: "item",
            fields: [field("part-of", "Part Of", "item", true)],
        },
    ],
};

async function mountPanel() {
    const wrapper = mount(ModelRelationshipsPanel, {
        props: { graphSlug: "item" },
        attachTo: document.body,
    });
    await flushPromises();
    return wrapper;
}

type PanelWrapper = Awaited<ReturnType<typeof mountPanel>>;

function chipLabelled(wrapper: PanelWrapper, label: string) {
    return wrapper
        .findAll("button.field-chip")
        .find((chip) => chip.text() === label)!;
}

describe("ModelRelationshipsPanel", () => {
    beforeEach(() => {
        mocks.addRelatedGroup.mockReset();
        mocks.addRelatedGroup.mockReturnValue("new-group");
        mocks.root.value = { id: "root-group" };
    });

    it("shows each field as a button that names the filter it adds", async () => {
        const wrapper = await mountPanel();

        const chip = chipLabelled(wrapper, "Collector");
        expect(chip.attributes("type")).toBe("button");
        expect(chip.attributes("aria-label")).toBe(
            "Add linked resource condition: Collector (Person)",
        );
        wrapper.unmount();
    });

    it("adds a Relationship filter for a field of the chosen model", async () => {
        const wrapper = await mountPanel();

        await chipLabelled(wrapper, "Collector").trigger("click");

        expect(mocks.addRelatedGroup).toHaveBeenCalledWith("root-group", {
            targetGraphSlug: "person",
            nodeGraphSlug: "item",
            nodeAlias: "collector_alias",
            isInverse: false,
        });
        wrapper.unmount();
    });

    it("follows a field of the other model backwards", async () => {
        const wrapper = await mountPanel();

        await chipLabelled(wrapper, "Works").trigger("click");

        expect(mocks.addRelatedGroup).toHaveBeenCalledWith("root-group", {
            targetGraphSlug: "person",
            nodeGraphSlug: "person",
            nodeAlias: "works_alias",
            isInverse: true,
        });
        wrapper.unmount();
    });

    it("follows a self link backwards from its Linked from row", async () => {
        const wrapper = await mountPanel();
        const selfRow = wrapper.findAll(".link-row").at(2)!;

        expect(selfRow.text()).toContain("Linked from");
        await chipLabelled(wrapper, "Part Of").trigger("click");

        expect(mocks.addRelatedGroup).toHaveBeenCalledWith("root-group", {
            targetGraphSlug: "item",
            nodeGraphSlug: "item",
            nodeAlias: "part-of_alias",
            isInverse: true,
        });
        wrapper.unmount();
    });

    it("announces the filter it added", async () => {
        const wrapper = await mountPanel();

        await chipLabelled(wrapper, "Collector").trigger("click");
        await flushPromises();

        expect(wrapper.find("[aria-live='polite']").text()).toBe(
            "Added a linked resource condition on Person resources, through Collector.",
        );
        wrapper.unmount();
    });

    it("scrolls the new filter into view", async () => {
        const newRow = document.createElement("div");
        newRow.dataset.queryItemId = "new-group";
        newRow.scrollIntoView = vi.fn();
        document.body.appendChild(newRow);
        const wrapper = await mountPanel();

        await chipLabelled(wrapper, "Collector").trigger("click");
        await flushPromises();

        expect(newRow.scrollIntoView).toHaveBeenCalledWith({
            block: "nearest",
        });
        newRow.remove();
        wrapper.unmount();
    });

    it("can add fields hidden until the row is expanded", async () => {
        const wrapper = await mountPanel();
        expect(chipLabelled(wrapper, "Maker")).toBeUndefined();

        await wrapper
            .findAll("button")
            .find((button) => button.text() === "Show 1 more field")!
            .trigger("click");
        await chipLabelled(wrapper, "Maker").trigger("click");

        expect(mocks.addRelatedGroup).toHaveBeenCalledWith(
            "root-group",
            expect.objectContaining({ nodeAlias: "maker_alias" }),
        );
        wrapper.unmount();
    });

    it("does nothing while there is no query", async () => {
        mocks.root.value = null;
        const wrapper = await mountPanel();

        await chipLabelled(wrapper, "Collector").trigger("click");

        expect(mocks.addRelatedGroup).not.toHaveBeenCalled();
        wrapper.unmount();
    });
});
