import type { AdvancedSearchFacet } from "@/arches_search/AdvancedSearch/types.ts";

// The operator lists for each datatype, keyed by datatype id ("edtf").
export function groupFacetsByDatatype(
    facets: AdvancedSearchFacet[],
): Record<string, AdvancedSearchFacet[]> {
    return facets.reduce<Record<string, AdvancedSearchFacet[]>>(
        (facetsByDatatype, facet) => {
            facetsByDatatype[facet.datatype_id] = [
                ...(facetsByDatatype[facet.datatype_id] ?? []),
                facet,
            ];
            return facetsByDatatype;
        },
        {},
    );
}
