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
    // What the clause's operand currently shows: picked terms or records,
    // or a number for the count operators. Empty before anything is picked.
    valuesText: string;
}

// Groups and plain-language sentences for one family of datatypes.
export interface OperatorExplanations {
    groupOperators(
        facets: AdvancedSearchFacet[],
        $gettext: Gettext,
    ): OperatorGroup[];
    describe(
        operator: string,
        context: OperatorExplanationContext,
        $gettext: Gettext,
    ): string | null;
}

export const REFERENCES_ANY = "REFERENCES_ANY";
export const REFERENCES_EXACTLY = "REFERENCES_EXACTLY";
export const REFERENCES_ALL = "REFERENCES_ALL";
export const REFERENCES_ONLY = "REFERENCES_ONLY";
export const REFERENCES_NONE_OF = "REFERENCES_NONE_OF";
export const DESCENDANT_OF = "DESCENDANT_OF";
export const ANCESTOR_OF = "ANCESTOR_OF";
export const COUNT_GREATER_THAN = "COUNT_GREATER_THAN";
export const COUNT_LESS_THAN = "COUNT_LESS_THAN";
export const HAS_ANY_VALUE = "HAS_ANY_VALUE";
export const HAS_NO_VALUE = "HAS_NO_VALUE";

// Vocabulary operators come from migration 0028_vocabulary_hierarchy_facets;
// only that set has REFERENCES_EXACTLY, and its REFERENCES_ANY includes
// narrower terms. The older reference set does not, so it is not explained.
const VOCABULARY_DATATYPES = new Set(["reference", "concept", "concept-list"]);
const RESOURCE_DATATYPES = new Set([
    "resource-instance",
    "resource-instance-list",
]);

const PRESENCE_OPERATORS = [HAS_ANY_VALUE, HAS_NO_VALUE];
const NUMBER_PATTERN = /^-?\d+(\.\d+)?$/;

interface GroupDefinition {
    label: string;
    operators: string[];
}

export function operatorExplanationsFor(
    datatype: string | undefined,
    facets: AdvancedSearchFacet[],
): OperatorExplanations | null {
    if (!datatype) {
        return null;
    }
    if (
        VOCABULARY_DATATYPES.has(datatype) &&
        hasOperators(facets, [REFERENCES_ANY, REFERENCES_EXACTLY])
    ) {
        return VOCABULARY_EXPLANATIONS;
    }
    if (RESOURCE_DATATYPES.has(datatype)) {
        return RESOURCE_EXPLANATIONS;
    }
    return null;
}

const VOCABULARY_EXPLANATIONS: OperatorExplanations = {
    groupOperators: (facets, $gettext) =>
        groupOperators(
            facets,
            [
                {
                    label: $gettext("Match terms"),
                    operators: [
                        REFERENCES_ANY,
                        REFERENCES_EXACTLY,
                        REFERENCES_ALL,
                        REFERENCES_ONLY,
                        REFERENCES_NONE_OF,
                    ],
                },
                {
                    label: $gettext("Hierarchy"),
                    operators: [DESCENDANT_OF, ANCESTOR_OF],
                },
                { label: $gettext("Presence"), operators: PRESENCE_OPERATORS },
            ],
            $gettext,
        ),
    describe: describeVocabularyOperator,
};

const RESOURCE_EXPLANATIONS: OperatorExplanations = {
    groupOperators: (facets, $gettext) =>
        groupOperators(
            facets,
            [
                {
                    label: $gettext("Match records"),
                    operators: [
                        REFERENCES_ANY,
                        REFERENCES_ALL,
                        REFERENCES_ONLY,
                        REFERENCES_NONE_OF,
                    ],
                },
                {
                    label: $gettext("Count"),
                    operators: [COUNT_GREATER_THAN, COUNT_LESS_THAN],
                },
                { label: $gettext("Presence"), operators: PRESENCE_OPERATORS },
            ],
            $gettext,
        ),
    describe: describeResourceOperator,
};

function hasOperators(
    facets: AdvancedSearchFacet[],
    operators: string[],
): boolean {
    const available = new Set(facets.map((facet) => facet.operator));
    return operators.every((operator) => available.has(operator));
}

// Operators the definitions do not mention stay visible under "Other".
function groupOperators(
    facets: AdvancedSearchFacet[],
    definitions: GroupDefinition[],
    $gettext: Gettext,
): OperatorGroup[] {
    const groups = definitions
        .map((definition) => ({
            label: definition.label,
            items: definition.operators
                .map((operator) =>
                    facets.find((facet) => facet.operator === operator),
                )
                .filter((facet): facet is AdvancedSearchFacet => !!facet),
        }))
        .filter((group) => group.items.length > 0);

    const groupedOperators = new Set(
        definitions.flatMap((definition) => definition.operators),
    );
    const ungroupedFacets = facets.filter(
        (facet) => !groupedOperators.has(facet.operator),
    );
    if (ungroupedFacets.length > 0) {
        groups.push({ label: $gettext("Other"), items: ungroupedFacets });
    }
    return groups;
}

export function describeVocabularyOperator(
    operator: string,
    context: OperatorExplanationContext,
    $gettext: Gettext,
): string | null {
    const values = {
        field: context.fieldLabel || $gettext("this field"),
        terms: context.valuesText || $gettext("the terms you pick"),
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

export function describeResourceOperator(
    operator: string,
    context: OperatorExplanationContext,
    $gettext: Gettext,
): string | null {
    // The operand is kept when switching between operators that take one
    // value, so a picked record's name must not be read as a count.
    const isNumber = NUMBER_PATTERN.test(context.valuesText.trim());
    const values = {
        field: context.fieldLabel || $gettext("this field"),
        records:
            (!isNumber && context.valuesText) ||
            $gettext("the records you pick"),
        count: isNumber ? context.valuesText.trim() : "",
    };
    switch (operator) {
        case REFERENCES_ANY:
            return $gettext(
                "Records where %{field} links to any of %{records}.",
                values,
                true,
            );
        case REFERENCES_ALL:
            return $gettext(
                "Records where %{field} links to all of %{records}. Other records can also be linked.",
                values,
                true,
            );
        case REFERENCES_ONLY:
            return $gettext(
                "Records where %{field} links to %{records} and nothing else.",
                values,
                true,
            );
        case REFERENCES_NONE_OF:
            return $gettext(
                "Records where %{field} links to none of %{records}.",
                values,
                true,
            );
        case COUNT_GREATER_THAN:
            return isNumber
                ? $gettext(
                      "Records where %{field} links to more than %{count} records.",
                      values,
                      true,
                  )
                : $gettext(
                      "Records where %{field} links to more records than the number you enter.",
                      values,
                      true,
                  );
        case COUNT_LESS_THAN:
            return isNumber
                ? $gettext(
                      "Records where %{field} links to fewer than %{count} records.",
                      values,
                      true,
                  )
                : $gettext(
                      "Records where %{field} links to fewer records than the number you enter.",
                      values,
                      true,
                  );
        case HAS_ANY_VALUE:
            return $gettext(
                "Records where %{field} links to at least one record.",
                values,
                true,
            );
        case HAS_NO_VALUE:
            return $gettext(
                "Records where %{field} links to no records.",
                values,
                true,
            );
    }
    return null;
}
