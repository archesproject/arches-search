import type { LandingFooter } from "@/arches_search/SearchLanding/types.ts";

/**
 * Footer content for the search landing page.
 *
 * The landing page shows no footer by default. To add one, a project
 * overrides this file at the same path in its own src folder
 * (src/arches_search/SearchLanding/landing-footer.ts) and returns its
 * organization details and links. Wrap user-facing text in $gettext from
 * useGettext() so it can be translated.
 */
export function useLandingFooter(): LandingFooter | null {
    return null;
}
