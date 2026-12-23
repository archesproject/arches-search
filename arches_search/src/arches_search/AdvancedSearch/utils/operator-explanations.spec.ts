import { describe, expect, it } from "vitest";

import {
    operatorDisplayLabel,
    describeDateOperator,
    describeEdtfOperator,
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
                label: "Match resources",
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
            "Match resources",
            "Presence",
        ]);
    });
});

describe("describeVocabularyOperator", () => {
    const context = { fieldLabel: "Material(s)", valuesText: "Ceramics" };

    it.each([
        [
            "REFERENCES_ANY",
            "Resources where Material(s) includes Ceramics or a narrower term.",
        ],
        [
            "REFERENCES_EXACTLY",
            "Resources where Material(s) includes Ceramics itself. Narrower terms don't count.",
        ],
        [
            "REFERENCES_ALL",
            "Resources where Material(s) includes all of Ceramics. Other terms can also be listed.",
        ],
        [
            "REFERENCES_ONLY",
            "Resources where Material(s) has exactly Ceramics and nothing else.",
        ],
        [
            "REFERENCES_NONE_OF",
            "Resources where Material(s) includes none of Ceramics and no narrower term.",
        ],
        [
            "DESCENDANT_OF",
            "Resources where Material(s) includes a term narrower than Ceramics. The picked terms themselves don't count.",
        ],
        [
            "ANCESTOR_OF",
            "Resources where Material(s) includes a term broader than Ceramics.",
        ],
        ["HAS_ANY_VALUE", "Resources where Material(s) has at least one term."],
        ["HAS_NO_VALUE", "Resources where Material(s) is empty."],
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
            "Resources where this field includes the terms you pick or a narrower term.",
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
        [
            "REFERENCES_ANY",
            "Resources where Creator links to any of Jane Smith.",
        ],
        [
            "REFERENCES_ALL",
            "Resources where Creator links to all of Jane Smith. Other resources can also be linked.",
        ],
        [
            "REFERENCES_ONLY",
            "Resources where Creator links to Jane Smith and nothing else.",
        ],
        [
            "REFERENCES_NONE_OF",
            "Resources where Creator links to none of Jane Smith.",
        ],
        [
            "HAS_ANY_VALUE",
            "Resources where Creator links to at least one resource.",
        ],
        ["HAS_NO_VALUE", "Resources where Creator links to no resources."],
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
        ).toBe("Resources where Creator links to more than 3 resources.");
        expect(
            describeResourceOperator(
                "COUNT_LESS_THAN",
                countContext,
                fillPlaceholders,
            ),
        ).toBe("Resources where Creator links to fewer than 3 resources.");
    });

    it("does not read a picked resource's name as a count", () => {
        expect(
            describeResourceOperator(
                "COUNT_GREATER_THAN",
                context,
                fillPlaceholders,
            ),
        ).toBe(
            "Resources where Creator links to more resources than the number you enter.",
        );
    });

    it("does not read a number as a resource name", () => {
        expect(
            describeResourceOperator(
                "REFERENCES_ANY",
                { fieldLabel: "Creator", valuesText: "3" },
                fillPlaceholders,
            ),
        ).toBe(
            "Resources where Creator links to any of the resources you pick.",
        );
    });

    it("uses placeholders before a field or resources are known", () => {
        expect(
            describeResourceOperator(
                "REFERENCES_ANY",
                { fieldLabel: "", valuesText: "" },
                fillPlaceholders,
            ),
        ).toBe(
            "Resources where this field links to any of the resources you pick.",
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

const EDTF_FACETS = [
    facet("EQUALS", "="),
    facet("NOT_EQUALS", "!="),
    facet("LESS_THAN", "<"),
    facet("GREATER_THAN", ">"),
    facet("LESS_THAN_OR_EQUALS", "<="),
    facet("GREATER_THAN_OR_EQUALS", ">="),
    facet("OVERLAPS", "overlaps"),
    facet("DURING", "is during"),
    facet("CONTAINS", "contains"),
    facet("STARTS_AT", "starts at"),
    facet("FINISHES_AT", "finishes at"),
    facet("HAS_NO_VALUE", "has no value"),
    facet("HAS_ANY_VALUE", "has any value"),
    facet("BETWEEN", "is between"),
    facet("NOT_BETWEEN", "is not between"),
];

describe("date operator groups", () => {
    it.each(["edtf", "date"])(
        "explains the operators of a %s field",
        (datatype) => {
            expect(
                operatorExplanationsFor(datatype, EDTF_FACETS),
            ).not.toBeNull();
        },
    );

    it("sorts EDTF operators into range, single date, start or end and presence", () => {
        const explanations = operatorExplanationsFor(
            "edtf",
            EDTF_FACETS,
        ) as OperatorExplanations;

        expect(
            summarize(
                explanations.groupOperators(EDTF_FACETS, fillPlaceholders),
            ),
        ).toEqual([
            {
                label: "Date range",
                operators: [
                    "BETWEEN",
                    "NOT_BETWEEN",
                    "OVERLAPS",
                    "DURING",
                    "CONTAINS",
                ],
            },
            {
                label: "Single date",
                operators: [
                    "EQUALS",
                    "NOT_EQUALS",
                    "LESS_THAN",
                    "GREATER_THAN",
                    "LESS_THAN_OR_EQUALS",
                    "GREATER_THAN_OR_EQUALS",
                ],
            },
            { label: "Start or end", operators: ["STARTS_AT", "FINISHES_AT"] },
            {
                label: "Presence",
                operators: ["HAS_ANY_VALUE", "HAS_NO_VALUE"],
            },
        ]);
    });

    it("replaces the comparison symbols with words", () => {
        const explanations = operatorExplanationsFor(
            "edtf",
            EDTF_FACETS,
        ) as OperatorExplanations;

        const labels = explanations
            .groupOperators(EDTF_FACETS, fillPlaceholders)
            .flatMap((group) => group.items)
            .map((item) => item.label);

        expect(labels).toEqual([
            "is between",
            "is not between",
            "overlaps",
            "is during",
            "contains",
            "is",
            "is not",
            "is before",
            "is after",
            "is on or before",
            "is on or after",
            "starts on",
            "ends on",
            "has any value",
            "has no value",
        ]);
    });

    it("does not change the operators it was given", () => {
        const explanations = operatorExplanationsFor(
            "edtf",
            EDTF_FACETS,
        ) as OperatorExplanations;

        explanations.groupOperators(EDTF_FACETS, fillPlaceholders);

        expect(EDTF_FACETS[2]).toEqual(facet("LESS_THAN", "<"));
    });
});

describe("describeEdtfOperator", () => {
    const single = { fieldLabel: "Creation Date", valuesText: "1940" };
    const range = {
        fieldLabel: "Creation Date",
        valuesText: "1940",
        secondValueText: "1945",
    };

    it.each([
        [
            "BETWEEN",
            "Resources whose Creation Date overlaps 1940 to 1945, even partly.",
        ],
        [
            "OVERLAPS",
            "Resources whose Creation Date overlaps 1940 to 1945, even partly.",
        ],
        [
            "NOT_BETWEEN",
            "Resources whose Creation Date falls completely outside 1940 to 1945.",
        ],
        [
            "DURING",
            "Resources whose Creation Date falls entirely within 1940 to 1945.",
        ],
        [
            "CONTAINS",
            "Resources whose Creation Date spans all of 1940 to 1945.",
        ],
    ])("describes the range operator %s", (operator, expected) => {
        expect(describeEdtfOperator(operator, range, fillPlaceholders)).toBe(
            expected,
        );
    });

    it.each([
        ["EQUALS", "Resources whose Creation Date includes 1940."],
        ["NOT_EQUALS", "Resources whose Creation Date does not include 1940."],
        ["LESS_THAN", "Resources whose Creation Date ends before 1940."],
        [
            "LESS_THAN_OR_EQUALS",
            "Resources whose Creation Date ends on or before 1940.",
        ],
        ["GREATER_THAN", "Resources whose Creation Date starts after 1940."],
        [
            "GREATER_THAN_OR_EQUALS",
            "Resources whose Creation Date starts on or after 1940.",
        ],
        ["STARTS_AT", "Resources whose Creation Date starts on 1940."],
        ["FINISHES_AT", "Resources whose Creation Date ends on 1940."],
        ["HAS_ANY_VALUE", "Resources that have a Creation Date."],
        ["HAS_NO_VALUE", "Resources with no Creation Date."],
    ])("describes the single-date operator %s", (operator, expected) => {
        expect(describeEdtfOperator(operator, single, fillPlaceholders)).toBe(
            expected,
        );
    });

    it("uses placeholders until both ends of a range are entered", () => {
        expect(
            describeEdtfOperator(
                "DURING",
                { fieldLabel: "Creation Date", valuesText: "1940" },
                fillPlaceholders,
            ),
        ).toBe(
            "Resources whose Creation Date falls entirely within the dates you enter.",
        );
        expect(
            describeEdtfOperator(
                "LESS_THAN",
                { fieldLabel: "Creation Date", valuesText: "" },
                fillPlaceholders,
            ),
        ).toBe("Resources whose Creation Date ends before the date you enter.");
    });
});

describe("describeDateOperator", () => {
    const single = { fieldLabel: "Accession date", valuesText: "2001-05-04" };

    it.each([
        ["EQUALS", "Resources whose Accession date is 2001-05-04."],
        ["LESS_THAN", "Resources whose Accession date is before 2001-05-04."],
        [
            "GREATER_THAN_OR_EQUALS",
            "Resources whose Accession date is on or after 2001-05-04.",
        ],
    ])("describes %s for a single day", (operator, expected) => {
        expect(describeDateOperator(operator, single, fillPlaceholders)).toBe(
            expected,
        );
    });

    it("describes a range", () => {
        expect(
            describeDateOperator(
                "BETWEEN",
                {
                    fieldLabel: "Accession date",
                    valuesText: "2001",
                    secondValueText: "2005",
                },
                fillPlaceholders,
            ),
        ).toBe("Resources whose Accession date falls within 2001 to 2005.");
    });

    it("does not describe EDTF-only operators", () => {
        expect(
            describeDateOperator("OVERLAPS", single, fillPlaceholders),
        ).toBeNull();
    });
});

describe("operatorDisplayLabel", () => {
    it("uses the plain-word label where the dropdown has one", () => {
        expect(
            operatorDisplayLabel(
                "edtf",
                EDTF_FACETS,
                "LESS_THAN",
                fillPlaceholders,
            ),
        ).toBe("is before");
    });

    it("keeps the facet's own label where there is no other", () => {
        expect(
            operatorDisplayLabel(
                "edtf",
                EDTF_FACETS,
                "OVERLAPS",
                fillPlaceholders,
            ),
        ).toBe("overlaps");
    });

    it("keeps the facet's own label for datatypes without explanations", () => {
        expect(
            operatorDisplayLabel(
                "string",
                [facet("LIKE", "is like")],
                "LIKE",
                fillPlaceholders,
            ),
        ).toBe("is like");
    });

    it("falls back to the operator code when it is not offered", () => {
        expect(
            operatorDisplayLabel("string", [], "LIKE", fillPlaceholders),
        ).toBe("LIKE");
    });
});
