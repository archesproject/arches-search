import { useGettext } from "vue3-gettext";

import { useLandingContent } from "@/arches_search/SearchLanding/landing-content.ts";

/**
 * The search bar's placeholder text: the project's own, from the
 * searchPlaceholder of its landing-content.ts branding, or a generic one.
 * The default lives here, not in landing-content.ts, because a project
 * that overrides that file replaces it whole.
 */
export function useSearchPlaceholder(): string {
    const { $gettext } = useGettext();
    const { branding } = useLandingContent();

    return (
        branding.searchPlaceholder ??
        $gettext("Search by keyword, record name, or term…")
    );
}
