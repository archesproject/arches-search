import { ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import TimeOperandEditor from "@/arches_search/AdvancedSearch/components/OperandPanel/components/TimeOperandEditor.vue";

import type { VueWrapper } from "@vue/test-utils";
import type {
    AdvancedSearchFacet,
    GraphModel,
    LiteralClause,
    Node,
} from "@/arches_search/AdvancedSearch/types.ts";

const GRAPH_SLUG = "item";
const GRAPH_ID = "graph-id";
const EDTF_NODE_ALIAS = "creation_date";
const DATE_NODE_ALIAS = "accession_date";

const NODE_DATATYPES: Record<string, string> = {
    [EDTF_NODE_ALIAS]: "edtf",
    [DATE_NODE_ALIAS]: "date",
};

const NODES = [
    {
        alias: EDTF_NODE_ALIAS,
        datatype: "edtf",
        name: "creation_date",
        card_x_node_x_widget_label: "Creation Date",
    },
    { alias: DATE_NODE_ALIAS, datatype: "date", name: "Accession date" },
] as Node[];

const DATE_FACETS = [
    { operator: "BETWEEN", label: "is between", arity: 2 },
    { operator: "LESS_THAN", label: "<", arity: 1 },
    { operator: "HAS_NO_VALUE", label: "has no value", arity: 0 },
] as AdvancedSearchFacet[];

vi.mock(
    "@/arches_search/AdvancedSearch/composables/useQueryBuilder.ts",
    () => ({
        useQueryBuilder: () => ({
            lookups: {
                getNodeDatatype: (_graphSlug: string, nodeAlias: string) =>
                    NODE_DATATYPES[nodeAlias],
                getOperatorArity: () => 1,
                getOperandComponent: () => undefined,
            },
        }),
    }),
);

vi.mock("@/arches_search/AdvancedSearch/api.ts", () => ({
    getDateBoundsForGraphId: vi
        .fn()
        .mockResolvedValue({ min_value: 18990101, max_value: 20261130 }),
}));

const OperatorSelectStub = {
    name: "OperatorSelect",
    props: [
        "modelValue",
        "options",
        "disabled",
        "datatype",
        "fieldLabel",
        "valuesText",
        "secondValueText",
        "accessibleLabel",
    ],
    emits: ["update:model-value"],
    template: "<div />",
};

const TimeSliderStub = {
    name: "TimeSlider",
    props: ["modelValue", "bounds", "showHandleLabels", "yearOnlyBounds"],
    template: "<div />",
};

const ClauseOperandBuilderStub = {
    name: "ClauseOperandBuilder",
    props: ["modelValue", "subjectTerminalNode", "subjectTerminalGraph"],
    template: '<div class="operand-builder" />',
};

function buildClause(
    nodeAlias: string,
    operator: string,
    operands: LiteralClause["operands"] = [],
): LiteralClause {
    return {
        type: "LITERAL",
        quantifier: "ANY",
        subject: {
            type: "NODE",
            graph_slug: GRAPH_SLUG,
            node_alias: nodeAlias,
            search_models: [],
        },
        operator,
        operands,
    } as LiteralClause;
}

async function mountEditor(
    clause: LiteralClause,
): Promise<VueWrapper<InstanceType<typeof TimeOperandEditor>>> {
    const wrapper = mount(TimeOperandEditor, {
        props: { clause },
        global: {
            provide: {
                datatypesToAdvancedSearchFacets: ref({
                    edtf: DATE_FACETS,
                    date: DATE_FACETS,
                }),
                graphs: ref([
                    { slug: GRAPH_SLUG, graphid: GRAPH_ID },
                ] as GraphModel[]),
                getNodesForGraphId: () => Promise.resolve(NODES),
            },
            stubs: {
                OperatorSelect: OperatorSelectStub,
                TimeSlider: TimeSliderStub,
                ClauseOperandBuilder: ClauseOperandBuilderStub,
            },
        },
    });
    await flushPromises();
    return wrapper;
}

const RANGE_OPERANDS = [
    { type: "LITERAL", value: "1940-08-01" },
    { type: "LITERAL", value: "1945", display_value: "1945" },
] as LiteralClause["operands"];

describe("TimeOperandEditor operator", () => {
    it("labels the operator dropdown, for sighted and screen reader users", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "BETWEEN"),
        );

        expect(wrapper.find(".time-operand-editor-label").text()).toBe(
            "Match dates that",
        );
        expect(
            wrapper.findComponent(OperatorSelectStub).props("accessibleLabel"),
        ).toBe("Match dates that");
    });

    it("gives the dropdown what it needs to explain each operator", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "BETWEEN", RANGE_OPERANDS),
        );

        expect(wrapper.findComponent(OperatorSelectStub).props()).toMatchObject(
            {
                modelValue: "BETWEEN",
                datatype: "edtf",
                fieldLabel: "Creation Date",
                valuesText: "1940-08-01",
                secondValueText: "1945",
            },
        );
    });

    it("applies the operator chosen in the dropdown", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "BETWEEN", RANGE_OPERANDS),
        );

        wrapper
            .findComponent(OperatorSelectStub)
            .vm.$emit("update:model-value", "LESS_THAN");

        const emitted = wrapper.emitted("update:clause") ?? [];
        expect(emitted[emitted.length - 1][0]).toMatchObject({
            operator: "LESS_THAN",
            operands: [],
        });
    });
});

describe("TimeOperandEditor values", () => {
    it("reads a range as 'From … to …'", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "BETWEEN"),
        );

        expect(
            wrapper
                .findAll(".time-operand-editor-value-label")
                .map((label) => label.text()),
        ).toEqual(["From", "to"]);
        expect(wrapper.findAll(".operand-builder")).toHaveLength(2);
    });

    it("asks for one date for a single-date operator", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "LESS_THAN"),
        );

        expect(
            wrapper
                .findAll(".time-operand-editor-value-label")
                .map((label) => label.text()),
        ).toEqual(["Date"]);
        expect(wrapper.findAll(".operand-builder")).toHaveLength(1);
    });

    it("asks for no dates for a presence operator", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "HAS_NO_VALUE"),
        );

        expect(wrapper.find(".time-operand-editor-values").exists()).toBe(
            false,
        );
    });

    it("shows the slider limits as years and leaves the dates to the inputs", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "BETWEEN"),
        );

        expect(wrapper.findComponent(TimeSliderStub).props()).toMatchObject({
            showHandleLabels: false,
            yearOnlyBounds: true,
        });
    });
});

describe("TimeOperandEditor EDTF examples", () => {
    it("shows EDTF examples for an EDTF field", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "BETWEEN"),
        );

        expect(
            wrapper
                .findAll(".time-operand-editor-examples code")
                .map((example) => example.text()),
        ).toEqual(["1940", "1940-08", "194X", "1940?", "1940/1945"]);
    });

    it("does not show EDTF examples for a plain date field", async () => {
        const wrapper = await mountEditor(
            buildClause(DATE_NODE_ALIAS, "BETWEEN"),
        );

        expect(wrapper.find(".time-operand-editor-examples").exists()).toBe(
            false,
        );
    });

    it("does not show EDTF examples when no dates are needed", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "HAS_NO_VALUE"),
        );

        expect(wrapper.find(".time-operand-editor-examples").exists()).toBe(
            false,
        );
    });
});

describe("TimeOperandEditor backwards ranges", () => {
    const BACKWARDS_OPERANDS = [
        { type: "LITERAL", value: "1950" },
        { type: "LITERAL", value: "1940" },
    ] as LiteralClause["operands"];

    it("warns when the From date is after the To date", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "BETWEEN", BACKWARDS_OPERANDS),
        );

        expect(wrapper.find(".time-operand-editor-reversed").text()).toContain(
            "The From date is after the To date",
        );
    });

    it("does not warn for a range in order", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "BETWEEN", RANGE_OPERANDS),
        );

        expect(wrapper.find(".time-operand-editor-reversed").exists()).toBe(
            false,
        );
    });

    it("does not warn about EDTF it cannot compare", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "BETWEEN", [
                { type: "LITERAL", value: "195X" },
                { type: "LITERAL", value: "1940" },
            ] as LiteralClause["operands"]),
        );

        expect(wrapper.find(".time-operand-editor-reversed").exists()).toBe(
            false,
        );
    });

    it("does not warn for a single-date operator", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "LESS_THAN", BACKWARDS_OPERANDS),
        );

        expect(wrapper.find(".time-operand-editor-reversed").exists()).toBe(
            false,
        );
    });

    it("swaps the dates when asked", async () => {
        const wrapper = await mountEditor(
            buildClause(EDTF_NODE_ALIAS, "BETWEEN", BACKWARDS_OPERANDS),
        );

        await wrapper
            .find(".time-operand-editor-reversed button")
            .trigger("click");

        const emitted = wrapper.emitted("update:clause") ?? [];
        expect(emitted[emitted.length - 1][0]).toMatchObject({
            operator: "BETWEEN",
            operands: [
                { type: "LITERAL", value: "1940" },
                { type: "LITERAL", value: "1950" },
            ],
        });
    });
});
