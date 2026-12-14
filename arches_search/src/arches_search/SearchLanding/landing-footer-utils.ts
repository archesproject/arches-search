import type {
    LandingFooter,
    LandingFooterColumn,
    LandingFooterLink,
} from "@/arches_search/SearchLanding/types.ts";

/**
 * A footer is worth showing when it names the organization or has at least
 * one link; anything less would be an empty band at the bottom of the page.
 */
export function hasFooterContent(
    footer: LandingFooter | null | undefined,
): footer is LandingFooter {
    if (!footer) {
        return false;
    }
    return (
        Boolean(footer.organization?.name?.trim()) ||
        nonEmptyColumns(footer.columns).length > 0
    );
}

/** Columns with a heading and at least one link. */
export function nonEmptyColumns(
    columns: LandingFooterColumn[] | undefined,
): LandingFooterColumn[] {
    return (columns ?? []).filter(
        (column) => column.heading.trim() !== "" && column.links.length > 0,
    );
}

export function isRouteLink(
    link: LandingFooterLink,
): link is Extract<LandingFooterLink, { routeName: string }> {
    return "routeName" in link;
}

/** Splits an address into lines, dropping blank ones. */
export function addressLines(address: string | null | undefined): string[] {
    return (address ?? "")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "");
}
