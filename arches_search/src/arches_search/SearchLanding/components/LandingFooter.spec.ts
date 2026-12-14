import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import LandingFooter from "@/arches_search/SearchLanding/components/LandingFooter.vue";

import { useLandingFooter } from "@/arches_search/SearchLanding/landing-footer.ts";

import type { LandingFooter as LandingFooterContent } from "@/arches_search/SearchLanding/types.ts";

vi.mock("vue3-gettext", () => ({
    useGettext: () => ({
        $gettext: (text: string) => text,
        interpolate: (text: string, values: Record<string, string>) =>
            text.replace(/%\{(\w+)\}/g, (_, key: string) => values[key] ?? ""),
    }),
}));

vi.mock("@/arches_search/SearchLanding/landing-footer.ts", () => ({
    useLandingFooter: vi.fn(),
}));

// Renders route links as plain anchors that name their route.
vi.mock("vue-router", () => ({
    RouterLink: {
        name: "RouterLink",
        props: { to: { type: Object, required: true } },
        template: "<a class='router-link' :data-route='to.name'><slot /></a>",
    },
}));

const FULL_FOOTER: LandingFooterContent = {
    organization: {
        name: "Example Institute",
        subtitle: "Reference Collections",
        logoUrl: "/static/logo.svg",
        description: "A catalogue of reference materials.",
        address: "1 Example Street\n\nExample City",
        email: "collections@example.org",
        hours: "By appointment",
    },
    columns: [
        {
            heading: "Explore",
            links: [
                { label: "Advanced search", routeName: "advanced-search" },
                {
                    label: "Accessibility",
                    url: "https://example.org/accessibility",
                    opensInNewTab: true,
                },
            ],
        },
        { heading: "Empty column", links: [] },
    ],
    acknowledgement: "Supported by a grant.",
    partners: [
        {
            name: "Partner One",
            logoUrl: "/static/partner.svg",
            url: "https://partner.example.org",
        },
    ],
    legalLinks: [{ label: "Privacy", url: "/privacy" }],
};

function mountFooter(content: LandingFooterContent | null) {
    vi.mocked(useLandingFooter).mockReturnValue(content);
    return mount(LandingFooter);
}

describe("LandingFooter", () => {
    beforeEach(() => {
        vi.mocked(useLandingFooter).mockReset();
    });

    it("renders nothing when the site has no footer", () => {
        const wrapper = mountFooter(null);

        expect(wrapper.find("footer").exists()).toBe(false);
    });

    it("renders nothing when the footer has no name and no links", () => {
        const wrapper = mountFooter({
            organization: { name: "  " },
            columns: [{ heading: "Help", links: [] }],
            acknowledgement: "Supported by a grant.",
        });

        expect(wrapper.find("footer").exists()).toBe(false);
    });

    it("shows the organization and its contact details", () => {
        const wrapper = mountFooter(FULL_FOOTER);
        const organization = wrapper.find(".landing-footer-organization");

        expect(organization.text()).toContain("Example Institute");
        expect(organization.text()).toContain("Reference Collections");
        expect(organization.text()).toContain(
            "A catalogue of reference materials.",
        );
        expect(
            wrapper
                .findAll(".landing-footer-address > span")
                .map((line) => line.text()),
        ).toEqual(["1 Example Street", "Example City"]);
        expect(
            wrapper.find("a[href='mailto:collections@example.org']").exists(),
        ).toBe(true);
        expect(organization.text()).toContain("By appointment");
        expect(wrapper.find(".landing-footer-logo").attributes("src")).toBe(
            "/static/logo.svg",
        );
    });

    it("leaves out contact details that aren't set", () => {
        const wrapper = mountFooter({
            organization: { name: "Example Institute" },
        });

        expect(wrapper.find("footer").exists()).toBe(true);
        expect(wrapper.find("address").exists()).toBe(false);
        expect(wrapper.find(".landing-footer-logo").exists()).toBe(false);
        expect(wrapper.find(".landing-footer-acknowledgement").exists()).toBe(
            false,
        );
    });

    it("shows a footer that only has links", () => {
        const wrapper = mountFooter({
            columns: [
                {
                    heading: "Explore",
                    links: [
                        {
                            label: "Advanced search",
                            routeName: "advanced-search",
                        },
                    ],
                },
            ],
        });

        expect(wrapper.find(".landing-footer-organization").exists()).toBe(
            false,
        );
        expect(wrapper.find(".landing-footer-column").text()).toContain(
            "Advanced search",
        );
    });

    it("renders route links and URL links, and skips empty columns", () => {
        const wrapper = mountFooter(FULL_FOOTER);

        const headings = wrapper
            .findAll(".landing-footer-column-heading")
            .map((heading) => heading.text());
        expect(headings).toEqual(["Explore"]);

        expect(
            wrapper.find(".router-link[data-route='advanced-search']").text(),
        ).toBe("Advanced search");

        const externalLink = wrapper.find(
            "a[href='https://example.org/accessibility']",
        );
        expect(externalLink.attributes("target")).toBe("_blank");
        expect(externalLink.attributes("rel")).toBe("noopener noreferrer");
        expect(externalLink.text()).toContain("(opens in a new tab)");

        const privacyLink = wrapper.find("a[href='/privacy']");
        expect(privacyLink.attributes("target")).toBeUndefined();
    });

    it("shows the acknowledgement and partner logos", () => {
        const wrapper = mountFooter(FULL_FOOTER);
        const acknowledgement = wrapper.find(".landing-footer-acknowledgement");

        expect(acknowledgement.text()).toContain("Supported by a grant.");
        expect(
            acknowledgement
                .find(".landing-footer-partner-logo")
                .attributes("alt"),
        ).toBe("Partner One");
    });

    it("uses the organization name for the copyright unless a holder is given", () => {
        const year = new Date().getFullYear();

        expect(
            mountFooter(FULL_FOOTER).find(".landing-footer-legal").text(),
        ).toContain(`© ${year} Example Institute`);
        expect(
            mountFooter({ ...FULL_FOOTER, copyrightHolder: "Example Trust" })
                .find(".landing-footer-legal")
                .text(),
        ).toContain(`© ${year} Example Trust`);
    });

    it("always credits Arches", () => {
        const wrapper = mountFooter({
            organization: { name: "Example Institute" },
        });

        expect(
            wrapper.find("a[href='https://www.archesproject.org/']").text(),
        ).toBe("Arches");
    });
});
