import { defineComponent, ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ClauseBuilder from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/ClauseBuilder/ClauseBuilder.vue";
import OperatorSelect from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/ClauseBuilder/components/OperatorSelect.vue";

import type { VueWrapper } from "@vue/test-utils";
import type {
    AdvancedSearchFacet,
    AdvancedSearchOperandComponent,
    GraphModel,
    LiteralClause,
    Node,
} from "@/arches_search/AdvancedSearch/types.ts";

const GRAPH_SLUG = "test_graph";
const GRAPH_ID = "graph-id";
const TEXT_NODE_ALIAS = "title";
const NUMBER_NODE_ALIAS = "height";
const REPEATABLE_NODE_ALIAS = "keywords";
const REFERENCE_NODE_ALIAS = "material";
const OTHER_REFERENCE_NODE_ALIAS = "object_type";
const LEGACY_REFERENCE_NODE_ALIAS = "legacy_material";
const RESOURCE_NODE_ALIAS = "creator";
const GEOMETRY_NODE_ALIAS = "location";
const DATE_NODE_ALIAS = "creation_date";
// Datatypes whose value is set in the side panel (map and time filters).
const PANEL_DATATYPES = new Set([
    "geojson-feature-collection",
    "edtf",
    "geometry-without-intersects",
]);
// The time filter chooses its own operator inside the panel.
const OPERATOR_IN_PANEL_DATATYPES = new Set(["edtf"]);
const GEOMETRY_WITHOUT_DEFAULT_NODE_ALIAS = "footprint";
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
    [REFERENCE_NODE_ALIAS]: "reference",
    [OTHER_REFERENCE_NODE_ALIAS]: "reference",
    [LEGACY_REFERENCE_NODE_ALIAS]: "legacy-reference",
    [RESOURCE_NODE_ALIAS]: "resource-instance-list",
    [GEOMETRY_NODE_ALIAS]: "geojson-feature-collection",
    [DATE_NODE_ALIAS]: "edtf",
    [GEOMETRY_WITHOUT_DEFAULT_NODE_ALIAS]: "geometry-without-intersects",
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
    reference: [
        { operator: "REFERENCES_ANY", label: "references any", arity: 1 },
        {
            operator: "REFERENCES_EXACTLY",
            label: "references exactly",
            arity: 1,
        },
        { operator: "HAS_NO_VALUE", label: "has no value", arity: 0 },
    ],
    "geojson-feature-collection": [
        { operator: "GEO_INTERSECTS", label: "intersects with", arity: 1 },
        { operator: "GEO_WITHIN", label: "is within", arity: 1 },
        { operator: "HAS_NO_VALUE", label: "has no value", arity: 0 },
    ],
    "geometry-without-intersects": [
        { operator: "GEO_WITHIN", label: "is within", arity: 1 },
    ],
    edtf: [
        { operator: "BETWEEN", label: "is between", arity: 2 },
        { operator: "LESS_THAN", label: "<", arity: 1 },
        { operator: "HAS_NO_VALUE", label: "has no value", arity: 0 },
    ],
    "resource-instance-list": [
        { operator: "REFERENCES_ANY", label: "references any", arity: 1 },
        { operator: "REFERENCES_ALL", label: "references all", arity: 1 },
        { operator: "HAS_NO_VALUE", label: "has no value", arity: 0 },
    ],
    "legacy-reference": [
        { operator: "REFERENCES_ANY", label: "references any", arity: 1 },
        { operator: "HAS_NO_VALUE", label: "has no value", arity: 0 },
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
    {
        alias: REFERENCE_NODE_ALIAS,
        datatype: "reference",
        name: "material",
        card_x_node_x_widget_label: "Material(s)",
    },
    {
        alias: OTHER_REFERENCE_NODE_ALIAS,
        datatype: "reference",
        name: "object_type",
        card_x_node_x_widget_label: "Type",
    },
    {
        alias: LEGACY_REFERENCE_NODE_ALIAS,
        datatype: "legacy-reference",
        name: "Legacy material",
    },
    {
        alias: RESOURCE_NODE_ALIAS,
        datatype: "resource-instance-list",
        name: "creator",
        card_x_node_x_widget_label: "Creator",
    },
    {
        alias: GEOMETRY_NODE_ALIAS,
        datatype: "geojson-feature-collection",
        name: "location",
    },
    { alias: DATE_NODE_ALIAS, datatype: "edtf", name: "creation_date" },
    {
        alias: GEOMETRY_WITHOUT_DEFAULT_NODE_ALIAS,
        datatype: "geometry-without-intersects",
        name: "footprint",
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
                getOperandComponent: (datatype: string) =>
                    PANEL_DATATYPES.has(datatype)
                        ? {
                              datatype_id: datatype,
                              sets_operator:
                                  OPERATOR_IN_PANEL_DATATYPES.has(datatype),
                          }
                        : undefined,
            },
        }),
    }),
);

// The global setup mock returns text untouched; fill placeholders so the
// operator help text can be checked as users read it.
// Like vue3-gettext, values are HTML-escaped unless the third argument is
// true, so double escaping shows up in tests.
vi.mock("vue3-gettext", () => ({
    useGettext: () => ({
        $gettext: (
            text: string,
            values?: Record<string, string>,
            disableHtmlEscaping = false,
        ) =>
            text.replace(/%\{(\w+)\}/g, (placeholder: string, key: string) => {
                const value = values?.[key];
                if (value === undefined) {
                    return placeholder;
                }
                return disableHtmlEscaping
                    ? value
                    : value
                          .replace(/&/g, "&amp;")
                          .replace(/</g, "&lt;")
                          .replace(/>/g, "&gt;");
            }),
    }),
}));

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
    operandComponent: AdvancedSearchOperandComponent | null = null,
): VueWrapper<InstanceType<typeof ClauseBuilder>> {
    return mount(ClauseBuilder, {
        props: {
            modelValue,
            operandComponent,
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
            quantifierSelect()?.find(".clause-builder-dropdown-help").text(),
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

describe("ClauseBuilder operator explanations", () => {
    function operatorSelectComponent(): VueWrapper<
        InstanceType<typeof OperatorSelect>
    > {
        return wrapper.findComponent(OperatorSelect);
    }

    it("passes the field's widget label and the picked terms", async () => {
        wrapper = mountClauseBuilder({
            ...buildClause(REFERENCE_NODE_ALIAS, "REFERENCES_ANY"),
            operands: [
                { type: "LITERAL", value: [], display_value: "Ceramics" },
            ],
        } as LiteralClause);
        await flushPromises();

        expect(operatorSelectComponent().props()).toMatchObject({
            fieldLabel: "Material(s)",
            valuesText: "Ceramics",
        });
    });

    it("falls back to the node name when there is no widget label", async () => {
        wrapper = mountClauseBuilder(buildClause(LEGACY_REFERENCE_NODE_ALIAS));
        await flushPromises();

        expect(operatorSelectComponent().props("fieldLabel")).toBe(
            "Legacy material",
        );
    });

    it("passes no terms before any are picked", async () => {
        wrapper = mountClauseBuilder(buildClause(REFERENCE_NODE_ALIAS));
        await flushPromises();

        expect(operatorSelectComponent().props("valuesText")).toBe("");
    });

    it("passes the field's operators through", async () => {
        wrapper = mountClauseBuilder(buildClause(REFERENCE_NODE_ALIAS));
        await flushPromises();

        expect(operatorSelectComponent().props("options")).toEqual(
            FACETS_BY_DATATYPE.reference,
        );
    });
});

describe("ClauseBuilder reference default operator", () => {
    beforeEach(async () => {
        wrapper = mountClauseBuilder(buildClause(""));
        await flushPromises();
    });

    it("defaults to 'references any' when a reference field is picked", async () => {
        await pickField(REFERENCE_NODE_ALIAS);

        expect(lastEmittedClause()).toMatchObject({
            subject: { node_alias: REFERENCE_NODE_ALIAS },
            operator: "REFERENCES_ANY",
            operands: [],
        });
    });

    it("also defaults to 'references any' with the older reference operators", async () => {
        await pickField(LEGACY_REFERENCE_NODE_ALIAS);

        expect(lastEmittedClause().operator).toBe("REFERENCES_ANY");
    });

    it("does not move focus into the term picker", async () => {
        await pickField(REFERENCE_NODE_ALIAS);

        const operand = wrapper.findComponent(ClauseOperandBuilderStub);
        expect(operand.exists()).toBe(true);
        expect(operand.props("shouldAutofocus")).toBe(false);
    });

    it("still prefers 'is like' for a text field", async () => {
        await pickField(TEXT_NODE_ALIAS);

        expect(lastEmittedClause().operator).toBe(LIKE_OPERATOR);
    });
});

describe("ClauseBuilder related resource fields", () => {
    beforeEach(async () => {
        wrapper = mountClauseBuilder(buildClause(""));
        await flushPromises();
    });

    it("defaults to 'references any' when a related resource field is picked", async () => {
        await pickField(RESOURCE_NODE_ALIAS);

        expect(lastEmittedClause().operator).toBe("REFERENCES_ANY");
    });

    it("tells the operator dropdown the field's datatype and label", async () => {
        await pickField(RESOURCE_NODE_ALIAS);

        const operatorDropdown = wrapper.findComponent(OperatorSelect);
        expect(operatorDropdown.props()).toMatchObject({
            datatype: "resource-instance-list",
            fieldLabel: "Creator",
        });
    });
});

describe("ClauseBuilder value input when the field changes", () => {
    beforeEach(async () => {
        wrapper = mountClauseBuilder(buildClause(""));
        await flushPromises();
    });

    it("rebuilds the term picker for the newly picked reference field", async () => {
        await pickField(REFERENCE_NODE_ALIAS);
        const firstInput = wrapper.findComponent(ClauseOperandBuilderStub).vm;

        await pickField(OTHER_REFERENCE_NODE_ALIAS);

        expect(lastEmittedClause().operator).toBe("REFERENCES_ANY");
        expect(wrapper.findComponent(ClauseOperandBuilderStub).vm).not.toBe(
            firstInput,
        );
        expect(
            wrapper
                .findComponent(ClauseOperandBuilderStub)
                .props("subjectTerminalNode"),
        ).toMatchObject({
            alias: OTHER_REFERENCE_NODE_ALIAS,
        });
    });

    it("rebuilds the text input for the newly picked text field", async () => {
        await pickField(TEXT_NODE_ALIAS);
        const firstInput = wrapper.findComponent(ClauseOperandBuilderStub).vm;

        await pickField(REPEATABLE_NODE_ALIAS);

        expect(lastEmittedClause().operator).toBe(LIKE_OPERATOR);
        expect(wrapper.findComponent(ClauseOperandBuilderStub).vm).not.toBe(
            firstInput,
        );
        expect(
            wrapper
                .findComponent(ClauseOperandBuilderStub)
                .props("subjectTerminalNode"),
        ).toMatchObject({
            alias: REPEATABLE_NODE_ALIAS,
        });
    });

    it("keeps the same input while the field stays the same", async () => {
        await pickField(REFERENCE_NODE_ALIAS);
        const firstInput = wrapper.findComponent(ClauseOperandBuilderStub).vm;

        operatorSelect().vm.$emit("update:model-value", "REFERENCES_EXACTLY");
        await flushPromises();

        expect(wrapper.findComponent(ClauseOperandBuilderStub).vm).toBe(
            firstInput,
        );
    });
});

describe("ClauseBuilder geometry fields", () => {
    beforeEach(async () => {
        wrapper = mountClauseBuilder(buildClause(""));
        await flushPromises();
    });

    it("defaults to 'intersects with' when a geometry field is picked", async () => {
        await pickField(GEOMETRY_NODE_ALIAS);

        expect(lastEmittedClause()).toMatchObject({
            subject: { node_alias: GEOMETRY_NODE_ALIAS },
            operator: "GEO_INTERSECTS",
        });
    });

    it("opens the map panel as soon as a geometry field is picked", async () => {
        await pickField(GEOMETRY_NODE_ALIAS);

        expect(wrapper.emitted("open-panel")).toHaveLength(1);
    });

    it("does not open a panel for a text field", async () => {
        await pickField(TEXT_NODE_ALIAS);

        expect(wrapper.emitted("open-panel")).toBeUndefined();
    });

    it("opens the time panel for a date field, whose operator is chosen there", async () => {
        await pickField(DATE_NODE_ALIAS);

        expect(lastEmittedClause().operator).toBeNull();
        expect(wrapper.emitted("open-panel")).toHaveLength(1);
    });

    it("does not open a panel that needs an operator when none is defaulted", async () => {
        await pickField(GEOMETRY_WITHOUT_DEFAULT_NODE_ALIAS);

        expect(lastEmittedClause().operator).toBeNull();
        expect(wrapper.emitted("open-panel")).toBeUndefined();
    });
});

describe("ClauseBuilder side panel button", () => {
    const TIME_FILTER = {
        datatype_id: "edtf",
        sets_operator: true,
        icon: "pi pi-calendar",
    } as AdvancedSearchOperandComponent;

    it("names the operator in words, as the dropdown does", async () => {
        wrapper = mountClauseBuilder(
            {
                ...buildClause(DATE_NODE_ALIAS, "LESS_THAN"),
                operands: [
                    { type: "LITERAL", value: "1940", display_value: "1940" },
                ],
            } as LiteralClause,
            TIME_FILTER,
        );
        await flushPromises();

        expect(wrapper.find(".clause-builder-panel-button").text()).toBe(
            "is before 1940",
        );
    });

    it("shows an ampersand in a value as written", async () => {
        wrapper = mountClauseBuilder(
            {
                ...buildClause(DATE_NODE_ALIAS, "LESS_THAN"),
                operands: [
                    {
                        type: "LITERAL",
                        value: "x",
                        display_value: "Smith & Co",
                    },
                ],
            } as LiteralClause,
            TIME_FILTER,
        );
        await flushPromises();

        expect(wrapper.find(".clause-builder-panel-button").text()).toBe(
            "is before Smith & Co",
        );
    });
});
