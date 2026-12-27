import type { FeatureCollection } from "geojson";
import type { GroupPayload } from "@/arches_search/AdvancedSearch/types.ts";
import type {
    DateRangeFilter,
    SearchRequestTerm,
} from "@/arches_search/SimpleSearch/types.ts";

export interface LandingTab {
    slug: string;
    label: string;
    icon: string;
    component: string;
    isFullWidth?: boolean;
}

export interface LandingBranding {
    eyebrow: string | null;
    title: string | null;
    subtitle: string | null;
    /**
     * Placeholder text in the search bar, on Search Home and Simple Search.
     * Leave it out for the generic default.
     */
    searchPlaceholder?: string | null;
}

/** A footer link: an arches-search route, or any URL. */
export type LandingFooterLink =
    | { label: string; routeName: string }
    | { label: string; url: string; opensInNewTab?: boolean };

export interface LandingFooterColumn {
    heading: string;
    links: LandingFooterLink[];
}

export interface LandingFooterOrganization {
    name: string;
    subtitle?: string | null;
    logoUrl?: string | null;
    description?: string | null;
    /** Shown on separate lines where the text has line breaks. */
    address?: string | null;
    email?: string | null;
    hours?: string | null;
}

export interface LandingFooterPartner {
    name: string;
    logoUrl: string;
    url?: string | null;
}

/**
 * Footer for the search landing page. Every part is optional; the footer
 * only appears when it has an organization name or at least one link.
 */
export interface LandingFooter {
    organization?: LandingFooterOrganization | null;
    columns?: LandingFooterColumn[];
    acknowledgement?: string | null;
    partners?: LandingFooterPartner[];
    /** Defaults to the organization name. */
    copyrightHolder?: string | null;
    legalLinks?: LandingFooterLink[];
}

export interface ResourceTypeCount {
    graphId: string;
    count: number;
}

export interface SearchDefinitionCountRequest {
    id: string;
    body: {
        terms: SearchRequestTerm[];
        query: GroupPayload | undefined;
        dateRange: DateRangeFilter | null;
        graphSlugs: string[];
        mapFilter: FeatureCollection | null;
    };
}
