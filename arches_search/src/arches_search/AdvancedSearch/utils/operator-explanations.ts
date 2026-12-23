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
    // The second value of a two-value operator, such as a date range's end.
    secondValueText?: string;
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
export const EQUALS = "EQUALS";
export const NOT_EQUALS = "NOT_EQUALS";
export const LESS_THAN = "LESS_THAN";
export const GREATER_THAN = "GREATER_THAN";
export const LESS_THAN_OR_EQUALS = "LESS_THAN_OR_EQUALS";
export const GREATER_THAN_OR_EQUALS = "GREATER_THAN_OR_EQUALS";
export const BETWEEN = "BETWEEN";
export const NOT_BETWEEN = "NOT_BETWEEN";
export const OVERLAPS = "OVERLAPS";
export const DURING = "DURING";
export const CONTAINS = "CONTAINS";
export const STARTS_AT = "STARTS_AT";
export const FINISHES_AT = "FINISHES_AT";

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

const EDTF_DATATYPE = "edtf";
const DATE_DATATYPE = "date";

interface GroupDefinition {
    label: string;
    operators: string[];
}

// The label an operator is shown with in the dropdown: a plain-word label
// where one is defined ("is before" for "<"), otherwise the facet's own.
export function operatorDisplayLabel(
    datatype: string | undefined,
    facets: AdvancedSearchFacet[],
    operator: string,
    $gettext: Gettext,
): string {
    const explanations = operatorExplanationsFor(datatype, facets);
    const groupedFacet = explanations
        ?.groupOperators(facets, $gettext)
        .flatMap((group) => group.items)
        .find((facet) => facet.operator === operator);
    return (
        groupedFacet?.label ??
        facets.find((facet) => facet.operator === operator)?.label ??
        operator
    );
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
    if (datatype === EDTF_DATATYPE) {
        return EDTF_EXPLANATIONS;
    }
    if (datatype === DATE_DATATYPE) {
        return DATE_EXPLANATIONS;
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
                    label: $gettext("Match resources"),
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

function dateOperatorGroups(
    facets: AdvancedSearchFacet[],
    $gettext: Gettext,
): OperatorGroup[] {
    return groupOperators(
        facets,
        [
            {
                label: $gettext("Date range"),
                operators: [BETWEEN, NOT_BETWEEN, OVERLAPS, DURING, CONTAINS],
            },
            {
                label: $gettext("Single date"),
                operators: [
                    EQUALS,
                    NOT_EQUALS,
                    LESS_THAN,
                    GREATER_THAN,
                    LESS_THAN_OR_EQUALS,
                    GREATER_THAN_OR_EQUALS,
                ],
            },
            {
                label: $gettext("Start or end"),
                operators: [STARTS_AT, FINISHES_AT],
            },
            { label: $gettext("Presence"), operators: PRESENCE_OPERATORS },
        ],
        $gettext,
        {
            [EQUALS]: $gettext("is"),
            [NOT_EQUALS]: $gettext("is not"),
            [LESS_THAN]: $gettext("is before"),
            [GREATER_THAN]: $gettext("is after"),
            [LESS_THAN_OR_EQUALS]: $gettext("is on or before"),
            [GREATER_THAN_OR_EQUALS]: $gettext("is on or after"),
            [STARTS_AT]: $gettext("starts on"),
            [FINISHES_AT]: $gettext("ends on"),
        },
    );
}

const EDTF_EXPLANATIONS: OperatorExplanations = {
    groupOperators: dateOperatorGroups,
    describe: describeEdtfOperator,
};

const DATE_EXPLANATIONS: OperatorExplanations = {
    groupOperators: dateOperatorGroups,
    describe: describeDateOperator,
};

function hasOperators(
    facets: AdvancedSearchFacet[],
    operators: string[],
): boolean {
    const available = new Set(facets.map((facet) => facet.operator));
    return operators.every((operator) => available.has(operator));
}

// Operators the definitions do not mention stay visible under "Other".
// labels, when given, replaces the facets' own labels in the list (for
// example "is before" in place of "<"); the facets themselves are unchanged.
function groupOperators(
    facets: AdvancedSearchFacet[],
    definitions: GroupDefinition[],
    $gettext: Gettext,
    labels: Record<string, string> = {},
): OperatorGroup[] {
    const relabel = (facet: AdvancedSearchFacet): AdvancedSearchFacet =>
        labels[facet.operator]
            ? { ...facet, label: labels[facet.operator] }
            : facet;
    const groups = definitions
        .map((definition) => ({
            label: definition.label,
            items: definition.operators
                .map((operator) =>
                    facets.find((facet) => facet.operator === operator),
                )
                .filter((facet): facet is AdvancedSearchFacet => !!facet)
                .map(relabel),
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
                "Resources where %{field} includes %{terms} or a narrower term.",
                values,
                true,
            );
        case REFERENCES_EXACTLY:
            return $gettext(
                "Resources where %{field} includes %{terms} itself. Narrower terms don't count.",
                values,
                true,
            );
        case REFERENCES_ALL:
            return $gettext(
                "Resources where %{field} includes all of %{terms}. Other terms can also be listed.",
                values,
                true,
            );
        case REFERENCES_ONLY:
            return $gettext(
                "Resources where %{field} has exactly %{terms} and nothing else.",
                values,
                true,
            );
        case REFERENCES_NONE_OF:
            return $gettext(
                "Resources where %{field} includes none of %{terms} and no narrower term.",
                values,
                true,
            );
        case DESCENDANT_OF:
            return $gettext(
                "Resources where %{field} includes a term narrower than %{terms}. The picked terms themselves don't count.",
                values,
                true,
            );
        case ANCESTOR_OF:
            return $gettext(
                "Resources where %{field} includes a term broader than %{terms}.",
                values,
                true,
            );
        case HAS_ANY_VALUE:
            return $gettext(
                "Resources where %{field} has at least one term.",
                values,
                true,
            );
        case HAS_NO_VALUE:
            return $gettext("Resources where %{field} is empty.", values, true);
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
            $gettext("the resources you pick"),
        count: isNumber ? context.valuesText.trim() : "",
    };
    switch (operator) {
        case REFERENCES_ANY:
            return $gettext(
                "Resources where %{field} links to any of %{records}.",
                values,
                true,
            );
        case REFERENCES_ALL:
            return $gettext(
                "Resources where %{field} links to all of %{records}. Other resources can also be linked.",
                values,
                true,
            );
        case REFERENCES_ONLY:
            return $gettext(
                "Resources where %{field} links to %{records} and nothing else.",
                values,
                true,
            );
        case REFERENCES_NONE_OF:
            return $gettext(
                "Resources where %{field} links to none of %{records}.",
                values,
                true,
            );
        case COUNT_GREATER_THAN:
            return isNumber
                ? $gettext(
                      "Resources where %{field} links to more than %{count} resources.",
                      values,
                      true,
                  )
                : $gettext(
                      "Resources where %{field} links to more resources than the number you enter.",
                      values,
                      true,
                  );
        case COUNT_LESS_THAN:
            return isNumber
                ? $gettext(
                      "Resources where %{field} links to fewer than %{count} resources.",
                      values,
                      true,
                  )
                : $gettext(
                      "Resources where %{field} links to fewer resources than the number you enter.",
                      values,
                      true,
                  );
        case HAS_ANY_VALUE:
            return $gettext(
                "Resources where %{field} links to at least one resource.",
                values,
                true,
            );
        case HAS_NO_VALUE:
            return $gettext(
                "Resources where %{field} links to no resources.",
                values,
                true,
            );
    }
    return null;
}

function dateSentenceValues(
    context: OperatorExplanationContext,
    $gettext: Gettext,
): Record<string, string> {
    const from = context.valuesText.trim();
    const to = (context.secondValueText ?? "").trim();
    return {
        field: context.fieldLabel || $gettext("this field"),
        date: from || $gettext("the date you enter"),
        range:
            from && to
                ? $gettext("%{from} to %{to}", { from, to }, true)
                : $gettext("the dates you enter"),
    };
}

// An EDTF value is a span ("1940" is all of 1940). The sentences follow the
// date range search: "=" means the span includes the date, "<" that it ends
// before it, and "is between" and "overlaps" both match any overlap.
export function describeEdtfOperator(
    operator: string,
    context: OperatorExplanationContext,
    $gettext: Gettext,
): string | null {
    const values = dateSentenceValues(context, $gettext);
    switch (operator) {
        case BETWEEN:
        case OVERLAPS:
            return $gettext(
                "Resources whose %{field} overlaps %{range}, even partly.",
                values,
                true,
            );
        case NOT_BETWEEN:
            return $gettext(
                "Resources whose %{field} falls completely outside %{range}.",
                values,
                true,
            );
        case DURING:
            return $gettext(
                "Resources whose %{field} falls entirely within %{range}.",
                values,
                true,
            );
        case CONTAINS:
            return $gettext(
                "Resources whose %{field} spans all of %{range}.",
                values,
                true,
            );
        case EQUALS:
            return $gettext(
                "Resources whose %{field} includes %{date}.",
                values,
                true,
            );
        case NOT_EQUALS:
            return $gettext(
                "Resources whose %{field} does not include %{date}.",
                values,
                true,
            );
        case LESS_THAN:
            return $gettext(
                "Resources whose %{field} ends before %{date}.",
                values,
                true,
            );
        case LESS_THAN_OR_EQUALS:
            return $gettext(
                "Resources whose %{field} ends on or before %{date}.",
                values,
                true,
            );
        case GREATER_THAN:
            return $gettext(
                "Resources whose %{field} starts after %{date}.",
                values,
                true,
            );
        case GREATER_THAN_OR_EQUALS:
            return $gettext(
                "Resources whose %{field} starts on or after %{date}.",
                values,
                true,
            );
        case STARTS_AT:
            return $gettext(
                "Resources whose %{field} starts on %{date}.",
                values,
                true,
            );
        case FINISHES_AT:
            return $gettext(
                "Resources whose %{field} ends on %{date}.",
                values,
                true,
            );
        case HAS_ANY_VALUE:
            return $gettext("Resources that have a %{field}.", values, true);
        case HAS_NO_VALUE:
            return $gettext("Resources with no %{field}.", values, true);
    }
    return null;
}

// A plain date field holds a single day.
export function describeDateOperator(
    operator: string,
    context: OperatorExplanationContext,
    $gettext: Gettext,
): string | null {
    const values = dateSentenceValues(context, $gettext);
    switch (operator) {
        case BETWEEN:
            return $gettext(
                "Resources whose %{field} falls within %{range}.",
                values,
                true,
            );
        case NOT_BETWEEN:
            return $gettext(
                "Resources whose %{field} falls outside %{range}.",
                values,
                true,
            );
        case EQUALS:
            return $gettext(
                "Resources whose %{field} is %{date}.",
                values,
                true,
            );
        case NOT_EQUALS:
            return $gettext(
                "Resources whose %{field} is not %{date}.",
                values,
                true,
            );
        case LESS_THAN:
            return $gettext(
                "Resources whose %{field} is before %{date}.",
                values,
                true,
            );
        case LESS_THAN_OR_EQUALS:
            return $gettext(
                "Resources whose %{field} is on or before %{date}.",
                values,
                true,
            );
        case GREATER_THAN:
            return $gettext(
                "Resources whose %{field} is after %{date}.",
                values,
                true,
            );
        case GREATER_THAN_OR_EQUALS:
            return $gettext(
                "Resources whose %{field} is on or after %{date}.",
                values,
                true,
            );
        case HAS_ANY_VALUE:
            return $gettext("Resources that have a %{field}.", values, true);
        case HAS_NO_VALUE:
            return $gettext("Resources with no %{field}.", values, true);
    }
    return null;
}
