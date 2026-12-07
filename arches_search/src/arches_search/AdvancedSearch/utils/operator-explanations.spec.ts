import { describe, expect, it } from "vitest";

import {
    describeVocabularyOperator,
    groupVocabularyOperators,
    isVocabularyOperatorSet,
} from "@/arches_search/AdvancedSearch/utils/operator-explanations.ts";

import type { AdvancedSearchFacet } from "@/arches_search/AdvancedSearch/types.ts";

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

describe("isVocabularyOperatorSet", () => {
    it("recognizes the vocabulary operators", () => {
        expect(isVocabularyOperatorSet(VOCABULARY_FACETS)).toBe(true);
    });

    it("rejects the older reference operators, which lack 'references exactly'", () => {
        expect(
            isVocabularyOperatorSet([
                facet("REFERENCES_ANY"),
                facet("HAS_NO_VALUE"),
            ]),
        ).toBe(false);
    });

    it("rejects other datatypes", () => {
        expect(isVocabularyOperatorSet([facet("LIKE"), facet("EQUALS")])).toBe(
            false,
        );
    });
});

describe("groupVocabularyOperators", () => {
    it("sorts operators into match, hierarchy and presence groups", () => {
        const groups = groupVocabularyOperators(
            VOCABULARY_FACETS,
            fillPlaceholders,
        );

        expect(
            groups.map((group) => ({
                label: group.label,
                operators: group.items.map((item) => item.operator),
            })),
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
        const groups = groupVocabularyOperators(
            [facet("REFERENCES_ANY"), facet("REFERENCES_EXACTLY")],
            fillPlaceholders,
        );

        expect(groups.map((group) => group.label)).toEqual(["Match terms"]);
    });

    it("keeps operators it does not know under 'Other'", () => {
        const groups = groupVocabularyOperators(
            [...VOCABULARY_FACETS, facet("SOMETHING_NEW")],
            fillPlaceholders,
        );

        expect(groups[groups.length - 1]).toEqual({
            label: "Other",
            items: [facet("SOMETHING_NEW")],
        });
    });
});

describe("describeVocabularyOperator", () => {
    const context = { fieldLabel: "Material(s)", termsText: "Ceramics" };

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
                { fieldLabel: "", termsText: "" },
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
