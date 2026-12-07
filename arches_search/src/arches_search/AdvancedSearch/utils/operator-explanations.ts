import type { AdvancedSearchFacet } from "@/arches_search/AdvancedSearch/types.ts";

// Matches vue3-gettext's $gettext: values are interpolated into %{name}.
export type Gettext = (
    msgid: string,
    parameters?: Record<string, string>,
    disableHtmlEscaping?: boolean,
) => string;

export interface OperatorGroup {
    label: string;
    items: AdvancedSearchFacet[];
}

export interface OperatorExplanationContext {
    fieldLabel: string;
    termsText: string;
}

// Operators shared by reference, concept and concept-list fields
// (migration 0028_vocabulary_hierarchy_facets).
export const REFERENCES_ANY = "REFERENCES_ANY";
export const REFERENCES_EXACTLY = "REFERENCES_EXACTLY";
export const REFERENCES_ALL = "REFERENCES_ALL";
export const REFERENCES_ONLY = "REFERENCES_ONLY";
export const REFERENCES_NONE_OF = "REFERENCES_NONE_OF";
export const DESCENDANT_OF = "DESCENDANT_OF";
export const ANCESTOR_OF = "ANCESTOR_OF";
export const HAS_ANY_VALUE = "HAS_ANY_VALUE";
export const HAS_NO_VALUE = "HAS_NO_VALUE";

const MATCH_TERMS_OPERATORS = [
    REFERENCES_ANY,
    REFERENCES_EXACTLY,
    REFERENCES_ALL,
    REFERENCES_ONLY,
    REFERENCES_NONE_OF,
];
const HIERARCHY_OPERATORS = [DESCENDANT_OF, ANCESTOR_OF];
const PRESENCE_OPERATORS = [HAS_ANY_VALUE, HAS_NO_VALUE];
const GROUPED_OPERATORS = new Set([
    ...MATCH_TERMS_OPERATORS,
    ...HIERARCHY_OPERATORS,
    ...PRESENCE_OPERATORS,
]);

// Only the vocabulary operator set has both; the older reference set and
// every other datatype keep the plain operator list.
export function isVocabularyOperatorSet(
    facets: AdvancedSearchFacet[],
): boolean {
    const operators = new Set(facets.map((facet) => facet.operator));
    return operators.has(REFERENCES_ANY) && operators.has(REFERENCES_EXACTLY);
}

export function groupVocabularyOperators(
    facets: AdvancedSearchFacet[],
    $gettext: Gettext,
): OperatorGroup[] {
    const groupDefinitions = [
        { label: $gettext("Match terms"), operators: MATCH_TERMS_OPERATORS },
        { label: $gettext("Hierarchy"), operators: HIERARCHY_OPERATORS },
        { label: $gettext("Presence"), operators: PRESENCE_OPERATORS },
    ];
    const groups = groupDefinitions
        .map((groupDefinition) => ({
            label: groupDefinition.label,
            items: groupDefinition.operators
                .map((operator) =>
                    facets.find((facet) => facet.operator === operator),
                )
                .filter((facet): facet is AdvancedSearchFacet => !!facet),
        }))
        .filter((group) => group.items.length > 0);

    const ungroupedFacets = facets.filter(
        (facet) => !GROUPED_OPERATORS.has(facet.operator),
    );
    if (ungroupedFacets.length > 0) {
        groups.push({ label: $gettext("Other"), items: ungroupedFacets });
    }
    return groups;
}

// Plain-language sentence for what a vocabulary operator finds, or null for
// an operator this module does not describe.
export function describeVocabularyOperator(
    operator: string,
    context: OperatorExplanationContext,
    $gettext: Gettext,
): string | null {
    const values = {
        field: context.fieldLabel || $gettext("this field"),
        terms: context.termsText || $gettext("the terms you pick"),
    };
    switch (operator) {
        case REFERENCES_ANY:
            return $gettext(
                "Records where %{field} includes %{terms} or a narrower term.",
                values,
                true,
            );
        case REFERENCES_EXACTLY:
            return $gettext(
                "Records where %{field} includes %{terms} itself. Narrower terms don't count.",
                values,
                true,
            );
        case REFERENCES_ALL:
            return $gettext(
                "Records where %{field} includes all of %{terms}. Other terms can also be listed.",
                values,
                true,
            );
        case REFERENCES_ONLY:
            return $gettext(
                "Records where %{field} has exactly %{terms} and nothing else.",
                values,
                true,
            );
        case REFERENCES_NONE_OF:
            return $gettext(
                "Records where %{field} includes none of %{terms} and no narrower term.",
                values,
                true,
            );
        case DESCENDANT_OF:
            return $gettext(
                "Records where %{field} includes a term narrower than %{terms}. The picked terms themselves don't count.",
                values,
                true,
            );
        case ANCESTOR_OF:
            return $gettext(
                "Records where %{field} includes a term broader than %{terms}.",
                values,
                true,
            );
        case HAS_ANY_VALUE:
            return $gettext(
                "Records where %{field} has at least one term.",
                values,
                true,
            );
        case HAS_NO_VALUE:
            return $gettext("Records where %{field} is empty.", values, true);
    }
    return null;
}
