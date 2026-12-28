import { ADVANCED_QUERY_KEY } from "@/arches_search/SimpleSearch/types.ts";

import type { SavedSearch } from "@/arches_search/SimpleSearch/types.ts";

export const SORT_A_TO_Z = "aToZ" as const;
export const SORT_Z_TO_A = "zToA" as const;
export const SORT_NEWEST = "newest" as const;
export const SORT_OLDEST = "oldest" as const;

export type SavedSearchSortValue =
    | typeof SORT_A_TO_Z
    | typeof SORT_Z_TO_A
    | typeof SORT_NEWEST
    | typeof SORT_OLDEST;

export interface TextSegment {
    text: string;
    isMatch: boolean;
}

/** A dynamic query re-runs its definition; anything else is stored results. */
export function isDynamicQuery(search: SavedSearch): boolean {
    const queryDefinition = search.query_definition;
    return (
        queryDefinition != null &&
        ("groups" in queryDefinition || "terms" in queryDefinition)
    );
}

/** Whether Advanced Search can open it: it holds an advanced query. */
export function hasAdvancedQuery(search: SavedSearch): boolean {
    const queries = search.query_definition?.queries;
    return (
        queries != null &&
        typeof queries === "object" &&
        ADVANCED_QUERY_KEY in queries
    );
}

/** Keeps searches whose name or description contains the filter text. */
export function filterSavedSearches(
    searches: SavedSearch[],
    filterText: string,
): SavedSearch[] {
    const term = filterText.trim().toLocaleLowerCase();
    if (!term) {
        return searches;
    }
    return searches.filter(
        (search) =>
            search.name.toLocaleLowerCase().includes(term) ||
            (search.description ?? "").toLocaleLowerCase().includes(term),
    );
}

function createdTime(search: SavedSearch): number {
    return new Date(search.created_at).getTime();
}

export function sortSavedSearches(
    searches: SavedSearch[],
    sortValue: SavedSearchSortValue,
): SavedSearch[] {
    const sorted = [...searches];
    switch (sortValue) {
        case SORT_Z_TO_A:
            return sorted.sort((left, right) =>
                right.name.localeCompare(left.name),
            );
        case SORT_NEWEST:
            return sorted.sort(
                (left, right) => createdTime(right) - createdTime(left),
            );
        case SORT_OLDEST:
            return sorted.sort(
                (left, right) => createdTime(left) - createdTime(right),
            );
        default:
            return sorted.sort((left, right) =>
                left.name.localeCompare(right.name),
            );
    }
}

/**
 * Splits text into the parts that match the filter text (case-insensitive)
 * and the parts between, so matches can be highlighted without v-html.
 */
export function splitByMatch(text: string, filterText: string): TextSegment[] {
    const term = filterText.trim().toLocaleLowerCase();
    if (!term) {
        return [{ text, isMatch: false }];
    }
    const lowerText = text.toLocaleLowerCase();
    const segments: TextSegment[] = [];
    let position = 0;
    let matchIndex = lowerText.indexOf(term);
    while (matchIndex !== -1) {
        if (matchIndex > position) {
            segments.push({
                text: text.slice(position, matchIndex),
                isMatch: false,
            });
        }
        segments.push({
            text: text.slice(matchIndex, matchIndex + term.length),
            isMatch: true,
        });
        position = matchIndex + term.length;
        matchIndex = lowerText.indexOf(term, position);
    }
    if (position < text.length) {
        segments.push({ text: text.slice(position), isMatch: false });
    }
    return segments;
}
