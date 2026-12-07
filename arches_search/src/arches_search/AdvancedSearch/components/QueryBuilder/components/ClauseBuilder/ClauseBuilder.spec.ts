import { defineComponent, ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ClauseBuilder from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/ClauseBuilder/ClauseBuilder.vue";

import type { VueWrapper } from "@vue/test-utils";
import type {
    AdvancedSearchFacet,
    GraphModel,
    LiteralClause,
    Node,
} from "@/arches_search/AdvancedSearch/types.ts";

const GRAPH_SLUG = "test_graph";
const GRAPH_ID = "graph-id";
const TEXT_NODE_ALIAS = "title";
const NUMBER_NODE_ALIAS = "height";
const REPEATABLE_NODE_ALIAS = "keywords";
const UNKNOWN_NODE_ALIAS = "unknown";
const LIKE_OPERATOR = "LIKE";
const EQUALS_OPERATOR = "EQUALS";
const GREATER_THAN_OPERATOR = "GT";
const QUANTIFIER_ANY = "ANY";
const QUANTIFIER_ALL = "ALL";
const QUANTIFIER_NONE = "NONE";
const QUANTIFIER_ARIA_LABEL = "Which values must match";

const NODE_DATATYPES: Record<string, string> = {
    [TEXT_NODE_ALIAS]: "string",
    [NUMBER_NODE_ALIAS]: "number",
    [REPEATABLE_NODE_ALIAS]: "string",
};

const FACETS_BY_DATATYPE = {
    string: [
        { operator: EQUALS_OPERATOR, label: "equals", arity: 1 },
        { operator: LIKE_OPERATOR, label: "is like", arity: 1 },
    ],
    number: [
        { operator: EQUALS_OPERATOR, label: "equals", arity: 1 },
        { operator: GREATER_THAN_OPERATOR, label: "greater than", arity: 1 },
    ],
} as unknown as Record<string, AdvancedSearchFacet[]>;

const NODES = [
    { alias: TEXT_NODE_ALIAS, datatype: "string" },
    { alias: NUMBER_NODE_ALIAS, datatype: "number" },
    {
        alias: REPEATABLE_NODE_ALIAS,
        datatype: "string",
        nodegroup_has_cardinality_n: true,
    },
] as Node[];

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

const PathBuilderStub = {
    name: "PathBuilder",
    props: ["selectedNode", "graphSlugs"],
    emits: ["update:selected-node"],
    template: "<div />",
};

const SelectStub = defineComponent({
    name: "SelectStub",
    props: {
        modelValue: { type: String, default: null },
        options: { type: Array, default: () => [] },
        placeholder: { type: String, default: "" },
    },
    emits: ["update:model-value"],
    template: '<div><slot name="header" /></div>',
});

const ClauseOperandBuilderStub = {
    name: "ClauseOperandBuilder",
    props: [
        "modelValue",
        "subjectTerminalNode",
        "subjectTerminalGraph",
        "shouldAutofocus",
    ],
    template: "<div />",
};

function buildClause(
    nodeAlias: string,
    operator: string | null = null,
    quantifier: string = QUANTIFIER_ANY,
): LiteralClause {
    return {
        type: "LITERAL",
        quantifier,
        subject: {
            type: "NODE",
            graph_slug: GRAPH_SLUG,
            node_alias: nodeAlias,
            search_models: [],
        },
        operator,
        operands: [],
    } as LiteralClause;
}

function mountClauseBuilder(
    modelValue: LiteralClause,
): VueWrapper<InstanceType<typeof ClauseBuilder>> {
    return mount(ClauseBuilder, {
        props: {
            modelValue,
            operandComponent: null,
            isEditingInPanel: false,
            "onUpdate:modelValue": (updatedClause: LiteralClause) =>
                wrapper.setProps({ modelValue: updatedClause }),
        },
        global: {
            provide: {
                datatypesToAdvancedSearchFacets: ref(FACETS_BY_DATATYPE),
                graphs: ref([
                    { slug: GRAPH_SLUG, graphid: GRAPH_ID },
                ] as GraphModel[]),
                getNodesForGraphId: () => Promise.resolve(NODES),
            },
            stubs: {
                PathBuilder: PathBuilderStub,
                Select: SelectStub,
                ClauseOperandBuilder: ClauseOperandBuilderStub,
            },
        },
    });
}

let wrapper: VueWrapper<InstanceType<typeof ClauseBuilder>>;

async function pickField(nodeAlias: string): Promise<void> {
    wrapper.findComponent(PathBuilderStub).vm.$emit("update:selected-node", {
        graph_slug: GRAPH_SLUG,
        node_alias: nodeAlias,
    });
    await flushPromises();
}

function lastEmittedClause(): LiteralClause {
    const emitted = wrapper.emitted("update:modelValue") ?? [];
    return emitted[emitted.length - 1][0] as LiteralClause;
}

function operatorSelect(): VueWrapper<InstanceType<typeof SelectStub>> {
    return wrapper
        .findAllComponents(SelectStub)
        .find(
            (select) => select.props("placeholder") === "Select an operator",
        )!;
}

function quantifierSelect(): VueWrapper<
    InstanceType<typeof SelectStub>
> | null {
    return (
        wrapper
            .findAllComponents(SelectStub)
            .find(
                (select) =>
                    select.attributes("aria-label") === QUANTIFIER_ARIA_LABEL,
            ) ?? null
    );
}

describe("ClauseBuilder default operator", () => {
    beforeEach(async () => {
        wrapper = mountClauseBuilder(buildClause(""));
        await flushPromises();
    });

    it("defaults to 'is like' when a text field is picked", async () => {
        await pickField(TEXT_NODE_ALIAS);

        expect(lastEmittedClause()).toMatchObject({
            subject: { node_alias: TEXT_NODE_ALIAS },
            operator: LIKE_OPERATOR,
            operands: [],
        });
    });

    it("leaves the operator empty for a field without 'is like'", async () => {
        await pickField(NUMBER_NODE_ALIAS);

        expect(lastEmittedClause()).toMatchObject({
            subject: { node_alias: NUMBER_NODE_ALIAS },
            operator: null,
        });
    });

    it("leaves the operator empty when the field's datatype is unknown", async () => {
        await pickField(UNKNOWN_NODE_ALIAS);

        expect(lastEmittedClause().operator).toBeNull();
    });

    it("replaces an earlier operator and operands when the field changes", async () => {
        wrapper = mountClauseBuilder({
            ...buildClause(NUMBER_NODE_ALIAS, GREATER_THAN_OPERATOR),
            operands: [{ type: "LITERAL", value: 3 }],
        } as LiteralClause);
        await flushPromises();

        await pickField(TEXT_NODE_ALIAS);

        expect(lastEmittedClause()).toMatchObject({
            operator: LIKE_OPERATOR,
            operands: [],
        });
    });

    it("shows 'is like' as the selected operator", async () => {
        await pickField(TEXT_NODE_ALIAS);

        expect(operatorSelect().props("modelValue")).toBe(LIKE_OPERATOR);
    });
});

describe("ClauseBuilder operand autofocus", () => {
    beforeEach(async () => {
        wrapper = mountClauseBuilder(buildClause(""));
        await flushPromises();
    });

    it("asks the operand input to take focus after a text field is picked", async () => {
        await pickField(TEXT_NODE_ALIAS);

        const operand = wrapper.findComponent(ClauseOperandBuilderStub);
        expect(operand.exists()).toBe(true);
        expect(operand.props("shouldAutofocus")).toBe(true);
    });

    it("does not move focus when the operator is chosen by hand", async () => {
        await pickField(NUMBER_NODE_ALIAS);
        operatorSelect().vm.$emit("update:model-value", EQUALS_OPERATOR);
        await flushPromises();

        const operand = wrapper.findComponent(ClauseOperandBuilderStub);
        expect(operand.exists()).toBe(true);
        expect(operand.props("shouldAutofocus")).toBe(false);
    });

    it("stops asking for focus once the user changes the operator", async () => {
        await pickField(TEXT_NODE_ALIAS);
        operatorSelect().vm.$emit("update:model-value", EQUALS_OPERATOR);
        await flushPromises();

        const operand = wrapper.findComponent(ClauseOperandBuilderStub);
        expect(operand.props("shouldAutofocus")).toBe(false);
    });

    it("does not ask for focus on a clause loaded with its operator already set", async () => {
        wrapper = mountClauseBuilder(
            buildClause(TEXT_NODE_ALIAS, LIKE_OPERATOR),
        );
        await flushPromises();

        const operand = wrapper.findComponent(ClauseOperandBuilderStub);
        expect(operand.exists()).toBe(true);
        expect(operand.props("shouldAutofocus")).toBe(false);
    });
});

describe("ClauseBuilder any/every value dropdown", () => {
    it("is hidden for a field that holds a single value", async () => {
        wrapper = mountClauseBuilder(buildClause(TEXT_NODE_ALIAS));
        await flushPromises();

        expect(quantifierSelect()).toBeNull();
    });

    it("is shown, defaulted to 'any value', for a repeatable field", async () => {
        wrapper = mountClauseBuilder(buildClause(REPEATABLE_NODE_ALIAS));
        await flushPromises();

        expect(quantifierSelect()?.props("modelValue")).toBe(QUANTIFIER_ANY);
    });

    it("explains its purpose at the top of the dropdown", async () => {
        wrapper = mountClauseBuilder(buildClause(REPEATABLE_NODE_ALIAS));
        await flushPromises();

        expect(
            quantifierSelect()?.find(".clause-builder-quantifier-help").text(),
        ).toBe(
            "This field can have more than one value. Choose whether at least one value or every value must match.",
        );
    });

    it("keeps a saved 'every value' on a repeatable field", async () => {
        wrapper = mountClauseBuilder(
            buildClause(REPEATABLE_NODE_ALIAS, LIKE_OPERATOR, QUANTIFIER_ALL),
        );
        await flushPromises();

        expect(quantifierSelect()?.props("modelValue")).toBe(QUANTIFIER_ALL);
    });

    it("is hidden for a single-value field even with a saved 'every value'", async () => {
        wrapper = mountClauseBuilder(
            buildClause(TEXT_NODE_ALIAS, LIKE_OPERATOR, QUANTIFIER_ALL),
        );
        await flushPromises();

        expect(quantifierSelect()).toBeNull();
    });

    it("is hidden when the clause matches no values", async () => {
        wrapper = mountClauseBuilder(
            buildClause(REPEATABLE_NODE_ALIAS, LIKE_OPERATOR, QUANTIFIER_NONE),
        );
        await flushPromises();

        expect(quantifierSelect()).toBeNull();
    });

    it("resets 'every value' to 'any value' when the field changes", async () => {
        wrapper = mountClauseBuilder(
            buildClause(REPEATABLE_NODE_ALIAS, LIKE_OPERATOR, QUANTIFIER_ALL),
        );
        await flushPromises();

        await pickField(TEXT_NODE_ALIAS);

        expect(lastEmittedClause().quantifier).toBe(QUANTIFIER_ANY);
    });

    it("keeps 'no value' when the field changes", async () => {
        wrapper = mountClauseBuilder(
            buildClause(REPEATABLE_NODE_ALIAS, LIKE_OPERATOR, QUANTIFIER_NONE),
        );
        await flushPromises();

        await pickField(TEXT_NODE_ALIAS);

        expect(lastEmittedClause().quantifier).toBe(QUANTIFIER_NONE);
    });
});
