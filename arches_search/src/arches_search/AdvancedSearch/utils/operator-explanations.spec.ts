import { describe, expect, it } from "vitest";

import {
    describeResourceOperator,
    describeVocabularyOperator,
    operatorExplanationsFor,
} from "@/arches_search/AdvancedSearch/utils/operator-explanations.ts";

import type { AdvancedSearchFacet } from "@/arches_search/AdvancedSearch/types.ts";
import type {
    OperatorExplanations,
    OperatorGroup,
} from "@/arches_search/AdvancedSearch/utils/operator-explanations.ts";

function fillPlaceholders(
    text: string,
    values?: Record<string, string>,
): string {
    return text.replace(
        /%\{(\w+)\}/g,
        (placeholder: string, key: string) => values?.[key] ?? placeholder,
    );
}

function facet(operator: string, label = operator): AdvancedSearchFacet {
    return { operator, label, arity: 1 } as AdvancedSearchFacet;
}

function summarize(
    groups: OperatorGroup[],
): { label: string; operators: string[] }[] {
    return groups.map((group) => ({
        label: group.label,
        operators: group.items.map((item) => item.operator),
    }));
}

const VOCABULARY_FACETS = [
    facet("REFERENCES_ANY", "references any"),
    facet("REFERENCES_EXACTLY", "references exactly"),
    facet("DESCENDANT_OF", "is narrower than"),
    facet("ANCESTOR_OF", "is broader than"),
    facet("REFERENCES_NONE_OF", "references none of"),
    facet("REFERENCES_ALL", "references all"),
    facet("REFERENCES_ONLY", "references only"),
    facet("HAS_NO_VALUE", "has no value"),
    facet("HAS_ANY_VALUE", "has any value"),
];

const RESOURCE_LIST_FACETS = [
    facet("REFERENCES_ANY", "references any"),
    facet("REFERENCES_ALL", "references all"),
    facet("REFERENCES_ONLY", "references only"),
    facet("REFERENCES_NONE_OF", "references none of"),
    facet("COUNT_GREATER_THAN", "count is greater than"),
    facet("COUNT_LESS_THAN", "count is less than"),
    facet("HAS_NO_VALUE", "has no value"),
    facet("HAS_ANY_VALUE", "has any value"),
];

describe("operatorExplanationsFor", () => {
    it.each(["reference", "concept", "concept-list"])(
        "explains the vocabulary operators of a %s field",
        (datatype) => {
            expect(
                operatorExplanationsFor(datatype, VOCABULARY_FACETS),
            ).not.toBeNull();
        },
    );

    it("does not explain the older reference operators, which lack 'references exactly'", () => {
        expect(
            operatorExplanationsFor("reference", [
                facet("REFERENCES_ANY"),
                facet("HAS_NO_VALUE"),
            ]),
        ).toBeNull();
    });

    it.each(["resource-instance", "resource-instance-list"])(
        "explains the operators of a %s field",
        (datatype) => {
            expect(
                operatorExplanationsFor(datatype, RESOURCE_LIST_FACETS),
            ).not.toBeNull();
        },
    );

    it("does not explain other datatypes", () => {
        expect(
            operatorExplanationsFor("string", [facet("LIKE"), facet("EQUALS")]),
        ).toBeNull();
    });

    it("does not explain a clause without a datatype", () => {
        expect(
            operatorExplanationsFor(undefined, VOCABULARY_FACETS),
        ).toBeNull();
    });
});

describe("vocabulary operator groups", () => {
    const explanations = operatorExplanationsFor(
        "reference",
        VOCABULARY_FACETS,
    ) as OperatorExplanations;

    it("sorts operators into match, hierarchy and presence groups", () => {
        expect(
            summarize(
                explanations.groupOperators(
                    VOCABULARY_FACETS,
                    fillPlaceholders,
                ),
            ),
        ).toEqual([
            {
                label: "Match terms",
                operators: [
                    "REFERENCES_ANY",
                    "REFERENCES_EXACTLY",
                    "REFERENCES_ALL",
                    "REFERENCES_ONLY",
                    "REFERENCES_NONE_OF",
                ],
            },
            {
                label: "Hierarchy",
                operators: ["DESCENDANT_OF", "ANCESTOR_OF"],
            },
            {
                label: "Presence",
                operators: ["HAS_ANY_VALUE", "HAS_NO_VALUE"],
            },
        ]);
    });

    it("drops groups with no operators", () => {
        const groups = explanations.groupOperators(
            [facet("REFERENCES_ANY"), facet("REFERENCES_EXACTLY")],
            fillPlaceholders,
        );

        expect(groups.map((group) => group.label)).toEqual(["Match terms"]);
    });

    it("keeps operators it does not know under 'Other'", () => {
        const groups = explanations.groupOperators(
            [...VOCABULARY_FACETS, facet("SOMETHING_NEW")],
            fillPlaceholders,
        );

        expect(groups[groups.length - 1]).toEqual({
            label: "Other",
            items: [facet("SOMETHING_NEW")],
        });
    });
});

describe("related resource operator groups", () => {
    const explanations = operatorExplanationsFor(
        "resource-instance-list",
        RESOURCE_LIST_FACETS,
    ) as OperatorExplanations;

    it("sorts operators into match, count and presence groups", () => {
        expect(
            summarize(
                explanations.groupOperators(
                    RESOURCE_LIST_FACETS,
                    fillPlaceholders,
                ),
            ),
        ).toEqual([
            {
                label: "Match records",
                operators: [
                    "REFERENCES_ANY",
                    "REFERENCES_ALL",
                    "REFERENCES_ONLY",
                    "REFERENCES_NONE_OF",
                ],
            },
            {
                label: "Count",
                operators: ["COUNT_GREATER_THAN", "COUNT_LESS_THAN"],
            },
            {
                label: "Presence",
                operators: ["HAS_ANY_VALUE", "HAS_NO_VALUE"],
            },
        ]);
    });

    it("has no count group for a single related resource field", () => {
        const singleFacets = RESOURCE_LIST_FACETS.filter(
            (candidate) => !candidate.operator.startsWith("COUNT_"),
        );

        const groups = explanations.groupOperators(
            singleFacets,
            fillPlaceholders,
        );

        expect(groups.map((group) => group.label)).toEqual([
            "Match records",
            "Presence",
        ]);
    });
});

describe("describeVocabularyOperator", () => {
    const context = { fieldLabel: "Material(s)", valuesText: "Ceramics" };

    it.each([
        [
            "REFERENCES_ANY",
            "Records where Material(s) includes Ceramics or a narrower term.",
        ],
        [
            "REFERENCES_EXACTLY",
            "Records where Material(s) includes Ceramics itself. Narrower terms don't count.",
        ],
        [
            "REFERENCES_ALL",
            "Records where Material(s) includes all of Ceramics. Other terms can also be listed.",
        ],
        [
            "REFERENCES_ONLY",
            "Records where Material(s) has exactly Ceramics and nothing else.",
        ],
        [
            "REFERENCES_NONE_OF",
            "Records where Material(s) includes none of Ceramics and no narrower term.",
        ],
        [
            "DESCENDANT_OF",
            "Records where Material(s) includes a term narrower than Ceramics. The picked terms themselves don't count.",
        ],
        [
            "ANCESTOR_OF",
            "Records where Material(s) includes a term broader than Ceramics.",
        ],
        ["HAS_ANY_VALUE", "Records where Material(s) has at least one term."],
        ["HAS_NO_VALUE", "Records where Material(s) is empty."],
    ])("describes %s", (operator, expected) => {
        expect(
            describeVocabularyOperator(operator, context, fillPlaceholders),
        ).toBe(expected);
    });

    it("uses placeholders before a field or terms are known", () => {
        expect(
            describeVocabularyOperator(
                "REFERENCES_ANY",
                { fieldLabel: "", valuesText: "" },
                fillPlaceholders,
            ),
        ).toBe(
            "Records where this field includes the terms you pick or a narrower term.",
        );
    });

    it("returns null for an operator it does not describe", () => {
        expect(
            describeVocabularyOperator("LIKE", context, fillPlaceholders),
        ).toBeNull();
    });
});

describe("describeResourceOperator", () => {
    const context = { fieldLabel: "Creator", valuesText: "Jane Smith" };

    it.each([
        ["REFERENCES_ANY", "Records where Creator links to any of Jane Smith."],
        [
            "REFERENCES_ALL",
            "Records where Creator links to all of Jane Smith. Other records can also be linked.",
        ],
        [
            "REFERENCES_ONLY",
            "Records where Creator links to Jane Smith and nothing else.",
        ],
        [
            "REFERENCES_NONE_OF",
            "Records where Creator links to none of Jane Smith.",
        ],
        [
            "HAS_ANY_VALUE",
            "Records where Creator links to at least one record.",
        ],
        ["HAS_NO_VALUE", "Records where Creator links to no records."],
    ])("describes %s", (operator, expected) => {
        expect(
            describeResourceOperator(operator, context, fillPlaceholders),
        ).toBe(expected);
    });

    it("describes the count operators with the number entered", () => {
        const countContext = { fieldLabel: "Creator", valuesText: "3" };

        expect(
            describeResourceOperator(
                "COUNT_GREATER_THAN",
                countContext,
                fillPlaceholders,
            ),
        ).toBe("Records where Creator links to more than 3 records.");
        expect(
            describeResourceOperator(
                "COUNT_LESS_THAN",
                countContext,
                fillPlaceholders,
            ),
        ).toBe("Records where Creator links to fewer than 3 records.");
    });

    it("does not read a picked record's name as a count", () => {
        expect(
            describeResourceOperator(
                "COUNT_GREATER_THAN",
                context,
                fillPlaceholders,
            ),
        ).toBe(
            "Records where Creator links to more records than the number you enter.",
        );
    });

    it("does not read a number as a record name", () => {
        expect(
            describeResourceOperator(
                "REFERENCES_ANY",
                { fieldLabel: "Creator", valuesText: "3" },
                fillPlaceholders,
            ),
        ).toBe("Records where Creator links to any of the records you pick.");
    });

    it("uses placeholders before a field or records are known", () => {
        expect(
            describeResourceOperator(
                "REFERENCES_ANY",
                { fieldLabel: "", valuesText: "" },
                fillPlaceholders,
            ),
        ).toBe(
            "Records where this field links to any of the records you pick.",
        );
    });

    it("returns null for an operator it does not describe", () => {
        expect(
            describeResourceOperator(
                "DESCENDANT_OF",
                context,
                fillPlaceholders,
            ),
        ).toBeNull();
    });
});
