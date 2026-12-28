import {
    TERM_KIND_CONTROLLED_TERM,
    TERM_KIND_RECORD,
} from "@/arches_search/SimpleSearch/types.ts";

import type { Feature, FeatureCollection, Position } from "geojson";
import type {
    ActiveFilterKind,
    SearchDefinition,
} from "@/arches_search/SimpleSearch/types.ts";

type Gettext = (message: string, parameters?: Record<string, string>) => string;
type Ngettext = (
    singular: string,
    plural: string,
    count: number,
    parameters?: Record<string, string>,
) => string;

export interface SummaryTerm {
    text: string;
    kind: ActiveFilterKind;
}

export interface SummaryFilter {
    id: string;
    label: string;
    value: string;
    isChanged: boolean;
    // Kept but not applied, with why
    note?: string;
}

export interface SummaryRow {
    id: string;
    label: string;
    value: string;
    isChanged: boolean;
    note?: string;
}

export interface SearchSummary {
    kind: string;
    title: string;
    description: string | null;
    // The description is the stand-in for a saved search that has none
    isDescriptionPlaceholder: boolean;
    rows: SummaryRow[];
}

export const SAVED_SEARCH_CHANGE_TERMS = "terms";
export const SAVED_SEARCH_CHANGE_TYPES = "types";
export const SAVED_SEARCH_CHANGE_AREA = "area";
export const SAVED_SEARCH_CHANGE_FILTERS = "filters";
export const SAVED_SEARCH_CHANGE_SORT = "sort";
export const SAVED_SEARCH_CHANGE_INCLUDE_RELATED = "includeRelated";

export type SavedSearchChange =
    | typeof SAVED_SEARCH_CHANGE_TERMS
    | typeof SAVED_SEARCH_CHANGE_TYPES
    | typeof SAVED_SEARCH_CHANGE_AREA
    | typeof SAVED_SEARCH_CHANGE_FILTERS
    | typeof SAVED_SEARCH_CHANGE_SORT
    | typeof SAVED_SEARCH_CHANGE_INCLUDE_RELATED;

export interface SearchSummaryInput {
    terms: SummaryTerm[];
    typeLabels: string[];
    // Every filter but terms and types, in the order the chips show them
    filters: SummaryFilter[];
    // True when each filter is a drawn area
    isAreaOnly: boolean;
    savedSearchName: string | null;
    // The saved search's own description; null or blank when it has none
    savedSearchDescription: string | null;
    changes: ReadonlySet<SavedSearchChange>;
    includeRelated: boolean;
    // Null while the default order is used
    sortLabel: string | null;
    // The resource type's own description, for a search of one type alone
    typeDescription: string | null;
    locale: string;
}

const ROW_SEARCHED_FOR = "searched-for";
const ROW_TYPES = "types";
const ROW_INCLUDE_RELATED = "include-related";
const ROW_SORT = "sort";

// Below either, a map preview would show too little to be worth drawing
export const MAP_PREVIEW_MIN_LOCATED = 3;
export const MAP_PREVIEW_MIN_SHARE = 0.25;

const BUFFER_UNIT_ABBREVIATIONS: Record<string, string> = {
    meters: "m",
    kilometers: "km",
    feet: "ft",
    yards: "yd",
    miles: "mi",
};

function formatList(items: string[], locale: string): string {
    try {
        return new Intl.ListFormat(locale, {
            style: "long",
            type: "conjunction",
        }).format(items);
    } catch {
        return items.join(", ");
    }
}

// Plain text in quotes, as typed; a term or resource by its name
function formatTermForTitle(term: SummaryTerm, $gettext: Gettext): string {
    if (
        term.kind === TERM_KIND_CONTROLLED_TERM ||
        term.kind === TERM_KIND_RECORD
    ) {
        return term.text;
    }
    return $gettext("“%{term}”", { term: term.text });
}

function formatTermForRow(term: SummaryTerm, $gettext: Gettext): string {
    if (term.kind === TERM_KIND_CONTROLLED_TERM) {
        return $gettext("%{term} (term)", { term: term.text });
    }
    if (term.kind === TERM_KIND_RECORD) {
        return $gettext("%{term} (resource)", { term: term.text });
    }
    return formatTermForTitle(term, $gettext);
}

function describeKind(
    input: SearchSummaryInput,
    $gettext: Gettext,
    $ngettext: Ngettext,
): string {
    if (input.savedSearchName !== null) {
        return $gettext("Saved search");
    }
    const termCount = input.terms.length;
    const filterCount = input.filters.length;
    if (termCount > 0 && filterCount > 0) {
        return $gettext("%{terms} + %{filters}", {
            terms: $ngettext(
                "%{count} search term",
                "%{count} search terms",
                termCount,
                { count: String(termCount) },
            ),
            filters: $ngettext(
                "%{count} filter",
                "%{count} filters",
                filterCount,
                { count: String(filterCount) },
            ),
        });
    }
    if (termCount > 0) {
        return $ngettext("Search term", "Search terms", termCount);
    }
    if (filterCount > 0) {
        if (input.isAreaOnly) {
            return $gettext("Area search");
        }
        return $ngettext("%{count} filter", "%{count} filters", filterCount, {
            count: String(filterCount),
        });
    }
    if (input.typeLabels.length > 0) {
        return $ngettext(
            "Resource type",
            "Resource types",
            input.typeLabels.length,
        );
    }
    return $gettext("No search term or filters");
}

function describeTypes(input: SearchSummaryInput, $gettext: Gettext): string {
    if (input.typeLabels.length === 0) {
        return $gettext("All types");
    }
    return formatList(input.typeLabels, input.locale);
}

function describeTitle(input: SearchSummaryInput, $gettext: Gettext): string {
    if (input.savedSearchName !== null) {
        return input.savedSearchName;
    }
    if (input.terms.length > 0) {
        return formatList(
            input.terms.map((term) => formatTermForTitle(term, $gettext)),
            input.locale,
        );
    }
    if (input.filters.length === 1) {
        return input.filters[0].value;
    }
    if (input.typeLabels.length > 0) {
        return describeTypes(input, $gettext);
    }
    return $gettext("All resources");
}

/** The card's heading and rows: what produced the results, as it is now. */
export function buildSearchSummary(
    input: SearchSummaryInput,
    $gettext: Gettext,
    $ngettext: Ngettext,
): SearchSummary {
    const rows: SummaryRow[] = [];
    const isSaved = input.savedSearchName !== null;

    // The title already names a single term; a saved search's title is its
    // name, so its terms get a row of their own
    if (input.terms.length > 1 || (isSaved && input.terms.length > 0)) {
        rows.push({
            id: ROW_SEARCHED_FOR,
            label: $gettext("Searched for"),
            value: formatList(
                input.terms.map((term) => formatTermForRow(term, $gettext)),
                input.locale,
            ),
            isChanged: input.changes.has(SAVED_SEARCH_CHANGE_TERMS),
        });
    }

    // Always shown, as the search's scope
    rows.push({
        id: ROW_TYPES,
        label: $gettext("Types"),
        value: describeTypes(input, $gettext),
        isChanged: input.changes.has(SAVED_SEARCH_CHANGE_TYPES),
    });

    for (const filter of input.filters) {
        rows.push({ ...filter });
    }

    // Left at their defaults they narrow nothing, so they show only when set
    // or when a saved search's value has been changed
    const isIncludeRelatedChanged = input.changes.has(
        SAVED_SEARCH_CHANGE_INCLUDE_RELATED,
    );
    if (input.includeRelated || isIncludeRelatedChanged) {
        rows.push({
            id: ROW_INCLUDE_RELATED,
            label: $gettext("Include related"),
            value: input.includeRelated ? $gettext("On") : $gettext("Off"),
            isChanged: isIncludeRelatedChanged,
        });
    }

    const isSortChanged = input.changes.has(SAVED_SEARCH_CHANGE_SORT);
    if (input.sortLabel !== null || isSortChanged) {
        rows.push({
            id: ROW_SORT,
            label: $gettext("Sort"),
            value: input.sortLabel ?? $gettext("Default"),
            isChanged: isSortChanged,
        });
    }

    const isTypeAlone =
        !isSaved &&
        input.terms.length === 0 &&
        input.filters.length === 0 &&
        input.typeLabels.length === 1;

    const savedSearchDescription = input.savedSearchDescription?.trim() || null;
    let description: string | null = null;
    if (isSaved) {
        description =
            savedSearchDescription ?? $gettext("No description available");
    } else if (isTypeAlone) {
        description = input.typeDescription || null;
    }

    return {
        kind: describeKind(input, $gettext, $ngettext),
        title: describeTitle(input, $gettext),
        description,
        isDescriptionPlaceholder: isSaved && savedSearchDescription === null,
        rows,
    };
}

function describeChange(change: SavedSearchChange, $gettext: Gettext): string {
    switch (change) {
        case SAVED_SEARCH_CHANGE_TERMS:
            return $gettext("search terms");
        case SAVED_SEARCH_CHANGE_TYPES:
            return $gettext("types");
        case SAVED_SEARCH_CHANGE_AREA:
            return $gettext("area");
        case SAVED_SEARCH_CHANGE_FILTERS:
            return $gettext("filters");
        case SAVED_SEARCH_CHANGE_SORT:
            return $gettext("sort");
        case SAVED_SEARCH_CHANGE_INCLUDE_RELATED:
            return $gettext("Include related setting");
    }
}

/** "You changed the sort and area since last save." Null for no changes. */
export function describeSavedSearchChanges(
    changes: ReadonlySet<SavedSearchChange>,
    locale: string,
    $gettext: Gettext,
): string | null {
    if (changes.size === 0) {
        return null;
    }
    return $gettext("You changed the %{changes} since last save.", {
        changes: formatList(
            [...changes].map((change) => describeChange(change, $gettext)),
            locale,
        ),
    });
}

function sameValue(first: unknown, second: unknown): boolean {
    return JSON.stringify(first ?? null) === JSON.stringify(second ?? null);
}

/** What differs between an opened saved search and the search as it is now. */
export function findSavedSearchChanges(
    saved: SearchDefinition | null,
    current: SearchDefinition,
): Set<SavedSearchChange> {
    const changes = new Set<SavedSearchChange>();
    if (saved === null) {
        return changes;
    }
    if (!sameValue(saved.terms, current.terms)) {
        changes.add(SAVED_SEARCH_CHANGE_TERMS);
    }
    if (
        !sameValue([...saved.graphSlugs].sort(), [...current.graphSlugs].sort())
    ) {
        changes.add(SAVED_SEARCH_CHANGE_TYPES);
    }
    if (!sameValue(saved.mapFilter?.features, current.mapFilter?.features)) {
        changes.add(SAVED_SEARCH_CHANGE_AREA);
    }
    if (!sameValue(saved.queries, current.queries)) {
        changes.add(SAVED_SEARCH_CHANGE_FILTERS);
    }
    if (!sameValue(saved.sort, current.sort)) {
        changes.add(SAVED_SEARCH_CHANGE_SORT);
    }
    if (saved.includeRelated !== current.includeRelated) {
        changes.add(SAVED_SEARCH_CHANGE_INCLUDE_RELATED);
    }
    return changes;
}

function describeShape(feature: Feature, $gettext: Gettext): string {
    switch (feature.geometry?.type) {
        case "Point":
        case "MultiPoint":
            return $gettext("Point");
        case "LineString":
        case "MultiLineString":
            return $gettext("Line");
        default:
            return $gettext("Polygon");
    }
}

/** "Polygon + 50 m", or "2 areas" when more than one is drawn. */
export function describeMapFilter(
    mapFilter: FeatureCollection | null,
    $gettext: Gettext,
    $ngettext: Ngettext,
): string | null {
    const features = mapFilter?.features ?? [];
    if (features.length === 0) {
        return null;
    }
    if (features.length > 1) {
        return $ngettext("%{count} area", "%{count} areas", features.length, {
            count: String(features.length),
        });
    }
    const [feature] = features;
    const shape = describeShape(feature, $gettext);
    const distance = Number(feature.properties?.buffer_distance ?? 0);
    if (!distance) {
        return shape;
    }
    const units = String(feature.properties?.buffer_units ?? "meters");
    return $gettext("%{shape} + %{distance} %{unit}", {
        shape,
        distance: String(distance),
        unit: BUFFER_UNIT_ABBREVIATIONS[units] ?? units,
    });
}

/** Whether enough results have a location for a map preview to help. */
export function shouldPreviewMap(
    locatedCount: number,
    totalCount: number,
): boolean {
    if (locatedCount === 0 || totalCount === 0) {
        return false;
    }
    return (
        locatedCount >= MAP_PREVIEW_MIN_LOCATED ||
        locatedCount / totalCount >= MAP_PREVIEW_MIN_SHARE
    );
}

function collectPositions(coordinates: unknown, into: Position[]): void {
    if (!Array.isArray(coordinates)) {
        return;
    }
    if (typeof coordinates[0] === "number") {
        into.push(coordinates as Position);
        return;
    }
    for (const child of coordinates) {
        collectPositions(child, into);
    }
}

/** The box around the results and any drawn area, as [west, south, east, north]. */
export function combineBounds(
    resultsBounds: [number, number, number, number] | null,
    mapFilter: FeatureCollection | null,
): [number, number, number, number] | null {
    const positions: Position[] = [];
    if (resultsBounds) {
        positions.push(
            [resultsBounds[0], resultsBounds[1]],
            [resultsBounds[2], resultsBounds[3]],
        );
    }
    for (const feature of mapFilter?.features ?? []) {
        if (feature.geometry && "coordinates" in feature.geometry) {
            collectPositions(feature.geometry.coordinates, positions);
        }
    }
    if (positions.length === 0) {
        return null;
    }
    const longitudes = positions.map((position) => position[0]);
    const latitudes = positions.map((position) => position[1]);
    return [
        Math.min(...longitudes),
        Math.min(...latitudes),
        Math.max(...longitudes),
        Math.max(...latitudes),
    ];
}
