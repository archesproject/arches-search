import { defineComponent, nextTick } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import OperatorSelect from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/ClauseBuilder/components/OperatorSelect.vue";

import type { VueWrapper } from "@vue/test-utils";
import type { AdvancedSearchFacet } from "@/arches_search/AdvancedSearch/types.ts";

vi.mock("vue3-gettext", () => ({
    useGettext: () => ({
        $gettext: (text: string, values?: Record<string, string>) =>
            text.replace(
                /%\{(\w+)\}/g,
                (placeholder: string, key: string) =>
                    values?.[key] ?? placeholder,
            ),
    }),
}));

interface OptionGroup {
    label: string;
    items: AdvancedSearchFacet[];
}

// Renders the header, every option and the footer inline, as one overlay.
const SelectStub = defineComponent({
    name: "SelectStub",
    props: {
        modelValue: { type: String, default: null },
        options: { type: Array, default: () => [] },
        optionGroupLabel: { type: String, default: undefined },
        optionGroupChildren: { type: String, default: undefined },
        placeholder: { type: String, default: "" },
    },
    emits: ["update:model-value", "show", "hide"],
    computed: {
        flatOptions(): AdvancedSearchFacet[] {
            if (!this.optionGroupChildren) {
                return this.options as AdvancedSearchFacet[];
            }
            return (this.options as OptionGroup[]).flatMap(
                (group) => group.items,
            );
        },
    },
    template: `
        <div class="p-select-overlay">
            <slot name="header" />
            <div v-for="option in flatOptions" :key="option.operator" class="stub-option">
                <slot name="option" :option="option" />
            </div>
            <slot name="footer" />
        </div>`,
});

function facet(operator: string, label: string): AdvancedSearchFacet {
    return { operator, label, arity: 1 } as AdvancedSearchFacet;
}

const VOCABULARY_FACETS = [
    facet("REFERENCES_ANY", "references any"),
    facet("REFERENCES_EXACTLY", "references exactly"),
    facet("DESCENDANT_OF", "is narrower than"),
    facet("HAS_NO_VALUE", "has no value"),
];
const TEXT_FACETS = [facet("LIKE", "is like"), facet("EQUALS", "equals")];

const RESOURCE_FACETS = [
    facet("REFERENCES_ANY", "references any"),
    facet("REFERENCES_ALL", "references all"),
    facet("COUNT_GREATER_THAN", "count is greater than"),
    facet("HAS_NO_VALUE", "has no value"),
];

function mountOperatorSelect(
    options: AdvancedSearchFacet[],
    modelValue: string | null = null,
    {
        datatype = "reference",
        fieldLabel = "Material(s)",
        valuesText = "Ceramics",
        secondValueText = "",
        accessibleLabel = "",
    }: {
        datatype?: string;
        fieldLabel?: string;
        valuesText?: string;
        secondValueText?: string;
        accessibleLabel?: string;
    } = {},
): VueWrapper<InstanceType<typeof OperatorSelect>> {
    return mount(OperatorSelect, {
        props: {
            modelValue,
            options,
            disabled: false,
            datatype,
            fieldLabel,
            valuesText,
            secondValueText,
            accessibleLabel,
        },
        global: { stubs: { Select: SelectStub } },
    });
}

function mockTouchScreen(): void {
    vi.stubGlobal(
        "matchMedia",
        vi.fn().mockReturnValue({
            matches: true,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        }),
    );
}

async function openDropdown(wrapper: VueWrapper): Promise<void> {
    wrapper.findComponent(SelectStub).vm.$emit("show");
    await nextTick();
    await nextTick();
}

function explanationText(wrapper: VueWrapper): string {
    return wrapper.find(".operator-select-explanation").text();
}

function optionElement(wrapper: VueWrapper, operator: string): HTMLElement {
    return wrapper.find(`[data-operator="${operator}"]`).element.parentElement!;
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("OperatorSelect for non-vocabulary fields", () => {
    it("shows the plain operator list with no explanation", () => {
        const wrapper = mountOperatorSelect(TEXT_FACETS, null, {
            datatype: "string",
        });

        const select = wrapper.findComponent(SelectStub);
        expect(select.props("options")).toEqual(TEXT_FACETS);
        expect(select.props("optionGroupLabel")).toBeUndefined();
        expect(wrapper.find(".operator-select-help").exists()).toBe(false);
        expect(wrapper.find(".operator-select-explanation").exists()).toBe(
            false,
        );
    });

    it("passes the chosen operator up", () => {
        const wrapper = mountOperatorSelect(TEXT_FACETS, null, {
            datatype: "string",
        });

        wrapper
            .findComponent(SelectStub)
            .vm.$emit("update:model-value", "EQUALS");

        expect(wrapper.emitted("update:model-value")).toEqual([["EQUALS"]]);
    });
});

describe("OperatorSelect for vocabulary fields", () => {
    it("groups the operators", () => {
        const wrapper = mountOperatorSelect(VOCABULARY_FACETS);

        const groups = wrapper
            .findComponent(SelectStub)
            .props("options") as OptionGroup[];
        expect(groups.map((group) => group.label)).toEqual([
            "Match terms",
            "Hierarchy",
            "Presence",
        ]);
    });

    it("tells pointer users to point at an operator", () => {
        const wrapper = mountOperatorSelect(VOCABULARY_FACETS);

        expect(wrapper.find(".operator-select-help").text()).toBe(
            "Point to an operator to see what it will find.",
        );
    });

    it("explains the current operator when the dropdown opens", async () => {
        const wrapper = mountOperatorSelect(
            VOCABULARY_FACETS,
            "REFERENCES_EXACTLY",
        );

        await openDropdown(wrapper);

        expect(explanationText(wrapper)).toContain("references exactly");
        expect(explanationText(wrapper)).toContain(
            "Resources where Material(s) includes Ceramics itself.",
        );
    });

    it("explains the first operator when none is chosen yet", async () => {
        const wrapper = mountOperatorSelect(VOCABULARY_FACETS);

        await openDropdown(wrapper);

        expect(explanationText(wrapper)).toContain(
            "Resources where Material(s) includes Ceramics or a narrower term.",
        );
    });

    it("follows the highlighted option", async () => {
        const wrapper = mountOperatorSelect(VOCABULARY_FACETS);
        await openDropdown(wrapper);

        optionElement(wrapper, "DESCENDANT_OF").classList.add("p-focus");
        await flushPromises();

        expect(explanationText(wrapper)).toContain(
            "includes a term narrower than Ceramics",
        );
    });

    it("stops following the highlight once the dropdown closes", async () => {
        const wrapper = mountOperatorSelect(VOCABULARY_FACETS);
        await openDropdown(wrapper);
        wrapper.findComponent(SelectStub).vm.$emit("hide");

        optionElement(wrapper, "HAS_NO_VALUE").classList.add("p-focus");
        await flushPromises();

        expect(explanationText(wrapper)).not.toContain("is empty");
    });

    it("has no info buttons on a pointer device", () => {
        const wrapper = mountOperatorSelect(VOCABULARY_FACETS);

        expect(wrapper.find(".operator-select-info").exists()).toBe(false);
    });
});

describe("OperatorSelect on touch screens", () => {
    it("tells touch users to tap i", async () => {
        mockTouchScreen();
        const wrapper = mountOperatorSelect(VOCABULARY_FACETS);
        await nextTick();

        expect(wrapper.find(".operator-select-help").text()).toBe(
            "Tap i to see what an operator will find. Tap its name to choose it.",
        );
    });

    it("previews an operator from its info button without choosing it", async () => {
        mockTouchScreen();
        const wrapper = mountOperatorSelect(VOCABULARY_FACETS);
        await openDropdown(wrapper);

        await wrapper
            .find('[data-operator="HAS_NO_VALUE"] .operator-select-info')
            .trigger("click");

        expect(explanationText(wrapper)).toContain(
            "Resources where Material(s) is empty.",
        );
        expect(wrapper.emitted("update:model-value")).toBeUndefined();
    });

    it("ignores highlight changes, which touch devices make on tap", async () => {
        mockTouchScreen();
        const wrapper = mountOperatorSelect(VOCABULARY_FACETS);
        await openDropdown(wrapper);

        optionElement(wrapper, "HAS_NO_VALUE").classList.add("p-focus");
        await flushPromises();

        expect(explanationText(wrapper)).toContain("or a narrower term");
    });

    it("labels each info button for screen readers", async () => {
        mockTouchScreen();
        const wrapper = mountOperatorSelect(VOCABULARY_FACETS);
        await nextTick();

        expect(
            wrapper
                .find('[data-operator="REFERENCES_ANY"] .operator-select-info')
                .attributes("aria-label"),
        ).toBe("What does references any find?");
    });
});

describe("OperatorSelect for related resource fields", () => {
    function mountResourceSelect(
        modelValue: string | null = null,
    ): VueWrapper<InstanceType<typeof OperatorSelect>> {
        return mountOperatorSelect(RESOURCE_FACETS, modelValue, {
            datatype: "resource-instance-list",
            fieldLabel: "Creator",
            valuesText: "Jane Smith",
        });
    }

    it("groups the operators by resources, count and presence", () => {
        const wrapper = mountResourceSelect();

        const groups = wrapper
            .findComponent(SelectStub)
            .props("options") as OptionGroup[];
        expect(groups.map((group) => group.label)).toEqual([
            "Match resources",
            "Count",
            "Presence",
        ]);
    });

    it("explains the current operator with the picked resources", async () => {
        const wrapper = mountResourceSelect("REFERENCES_ANY");

        await openDropdown(wrapper);

        expect(explanationText(wrapper)).toContain(
            "Resources where Creator links to any of Jane Smith.",
        );
    });

    it("follows the highlighted option", async () => {
        const wrapper = mountResourceSelect("REFERENCES_ANY");
        await openDropdown(wrapper);

        optionElement(wrapper, "REFERENCES_ALL").classList.add("p-focus");
        await flushPromises();

        expect(explanationText(wrapper)).toContain(
            "links to all of Jane Smith",
        );
    });
});

describe("OperatorSelect for date fields", () => {
    const DATE_FACETS = [
        facet("BETWEEN", "is between"),
        facet("LESS_THAN", "<"),
        facet("HAS_NO_VALUE", "has no value"),
    ];

    function mountDateSelect(
        modelValue: string | null = null,
    ): VueWrapper<InstanceType<typeof OperatorSelect>> {
        return mountOperatorSelect(DATE_FACETS, modelValue, {
            datatype: "edtf",
            fieldLabel: "Creation Date",
            valuesText: "1940",
            secondValueText: "1945",
            accessibleLabel: "Match dates that",
        });
    }

    it("lists operators in words, not symbols", () => {
        const wrapper = mountDateSelect();

        const labels = (
            wrapper.findComponent(SelectStub).props("options") as OptionGroup[]
        )
            .flatMap((group) => group.items)
            .map((item) => item.label);
        expect(labels).toContain("is before");
        expect(labels).not.toContain("<");
    });

    it("names the explained operator in words", async () => {
        const wrapper = mountDateSelect("LESS_THAN");

        await openDropdown(wrapper);

        expect(wrapper.find(".operator-select-explanation-label").text()).toBe(
            "is before",
        );
    });

    it("explains a range with both of its dates", async () => {
        const wrapper = mountDateSelect("BETWEEN");

        await openDropdown(wrapper);

        expect(explanationText(wrapper)).toContain(
            "Resources whose Creation Date overlaps 1940 to 1945, even partly.",
        );
    });

    it("uses the given accessible label", () => {
        const wrapper = mountDateSelect();

        expect(wrapper.findComponent(SelectStub).attributes("aria-label")).toBe(
            "Match dates that",
        );
    });
});
