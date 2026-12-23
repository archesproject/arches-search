<script setup lang="ts">
import { computed } from "vue";
import { useGettext } from "vue3-gettext";
import { RouterLink } from "vue-router";

import { useLandingFooter } from "@/arches_search/SearchLanding/landing-footer.ts";
import {
    addressLines,
    hasFooterContent,
    isRouteLink,
    nonEmptyColumns,
} from "@/arches_search/SearchLanding/landing-footer-utils.ts";

import type {
    LandingFooterColumn,
    LandingFooterLink,
    LandingFooterOrganization,
    LandingFooterPartner,
} from "@/arches_search/SearchLanding/types.ts";

const ARCHES_PROJECT_URL = "https://www.archesproject.org/";

const { $gettext, interpolate } = useGettext();
const footer = useLandingFooter();

const isVisible = hasFooterContent(footer);
const currentYear = new Date().getFullYear();

const organization = computed<LandingFooterOrganization | null>(
    () => footer?.organization ?? null,
);
const columns = computed<LandingFooterColumn[]>(() =>
    nonEmptyColumns(footer?.columns),
);
const organizationAddressLines = computed<string[]>(() =>
    addressLines(organization.value?.address),
);
const partners = computed<LandingFooterPartner[]>(() => footer?.partners ?? []);
const legalLinks = computed<LandingFooterLink[]>(
    () => footer?.legalLinks ?? [],
);
const hasAcknowledgement = computed<boolean>(
    () => Boolean(footer?.acknowledgement) || partners.value.length > 0,
);
const copyrightHolder = computed<string>(
    () => footer?.copyrightHolder || organization.value?.name || "",
);
const copyrightNotice = computed<string>(() =>
    interpolate($gettext("© %{year} %{holder}"), {
        year: String(currentYear),
        holder: copyrightHolder.value,
    }),
);

function linkTarget(link: LandingFooterLink): string | undefined {
    if (isRouteLink(link) || !link.opensInNewTab) {
        return undefined;
    }
    return "_blank";
}
</script>

<template>
    <footer
        v-if="isVisible"
        class="landing-footer"
        :aria-label="$gettext('About this site')"
    >
        <div class="landing-footer-inner">
            <div class="landing-footer-main">
                <div
                    v-if="organization"
                    class="landing-footer-organization"
                >
                    <div class="landing-footer-brand">
                        <img
                            v-if="organization.logoUrl"
                            class="landing-footer-logo"
                            alt=""
                            :src="organization.logoUrl"
                        />
                        <span class="landing-footer-name">
                            <span class="landing-footer-name-title">
                                {{ organization.name }}
                            </span>
                            <span
                                v-if="organization.subtitle"
                                class="landing-footer-name-subtitle"
                            >
                                {{ organization.subtitle }}
                            </span>
                        </span>
                    </div>
                    <p
                        v-if="organization.description"
                        class="landing-footer-description"
                    >
                        {{ organization.description }}
                    </p>
                    <address
                        v-if="
                            organizationAddressLines.length > 0 ||
                            organization.email ||
                            organization.hours
                        "
                        class="landing-footer-contact"
                    >
                        <span
                            v-if="organizationAddressLines.length > 0"
                            class="landing-footer-contact-item"
                        >
                            <i
                                class="pi pi-map-marker"
                                aria-hidden="true"
                            />
                            <span class="landing-footer-address">
                                <span
                                    v-for="line in organizationAddressLines"
                                    :key="line"
                                >
                                    {{ line }}
                                </span>
                            </span>
                        </span>
                        <span
                            v-if="organization.email"
                            class="landing-footer-contact-item"
                        >
                            <i
                                class="pi pi-envelope"
                                aria-hidden="true"
                            />
                            <a :href="`mailto:${organization.email}`">
                                {{ organization.email }}
                            </a>
                        </span>
                        <span
                            v-if="organization.hours"
                            class="landing-footer-contact-item"
                        >
                            <i
                                class="pi pi-clock"
                                aria-hidden="true"
                            />
                            <span>{{ organization.hours }}</span>
                        </span>
                    </address>
                </div>

                <nav
                    v-for="column in columns"
                    :key="column.heading"
                    class="landing-footer-column"
                    :aria-label="column.heading"
                >
                    <h2 class="landing-footer-column-heading">
                        {{ column.heading }}
                    </h2>
                    <ul class="landing-footer-links">
                        <li
                            v-for="link in column.links"
                            :key="link.label"
                        >
                            <RouterLink
                                v-if="isRouteLink(link)"
                                :to="{ name: link.routeName }"
                            >
                                {{ link.label }}
                            </RouterLink>
                            <a
                                v-else
                                :href="link.url"
                                :target="linkTarget(link)"
                                :rel="
                                    link.opensInNewTab
                                        ? 'noopener noreferrer'
                                        : undefined
                                "
                            >
                                <span>{{ link.label }}</span>
                                <template v-if="link.opensInNewTab">
                                    <i
                                        class="pi pi-external-link"
                                        aria-hidden="true"
                                    />
                                    <span
                                        class="landing-footer-visually-hidden"
                                    >
                                        {{ $gettext("(opens in a new tab)") }}
                                    </span>
                                </template>
                            </a>
                        </li>
                    </ul>
                </nav>
            </div>

            <div
                v-if="hasAcknowledgement"
                class="landing-footer-acknowledgement"
            >
                <p
                    v-if="footer?.acknowledgement"
                    class="landing-footer-acknowledgement-text"
                >
                    {{ footer.acknowledgement }}
                </p>
                <ul
                    v-if="partners.length > 0"
                    class="landing-footer-partners"
                    :aria-label="$gettext('Partners')"
                >
                    <li
                        v-for="partner in partners"
                        :key="partner.name"
                    >
                        <a
                            v-if="partner.url"
                            :href="partner.url"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <img
                                class="landing-footer-partner-logo"
                                :alt="partner.name"
                                :src="partner.logoUrl"
                            />
                        </a>
                        <img
                            v-else
                            class="landing-footer-partner-logo"
                            :alt="partner.name"
                            :src="partner.logoUrl"
                        />
                    </li>
                </ul>
            </div>

            <div class="landing-footer-legal">
                <span v-if="copyrightHolder">{{ copyrightNotice }}</span>
                <nav
                    v-if="legalLinks.length > 0"
                    class="landing-footer-legal-links"
                    :aria-label="$gettext('Legal')"
                >
                    <template
                        v-for="link in legalLinks"
                        :key="link.label"
                    >
                        <RouterLink
                            v-if="isRouteLink(link)"
                            :to="{ name: link.routeName }"
                        >
                            {{ link.label }}
                        </RouterLink>
                        <a
                            v-else
                            :href="link.url"
                            :target="linkTarget(link)"
                            :rel="
                                link.opensInNewTab
                                    ? 'noopener noreferrer'
                                    : undefined
                            "
                        >
                            {{ link.label }}
                        </a>
                    </template>
                </nav>
                <span class="landing-footer-powered-by">
                    <span>{{ $gettext("Built with") }}</span>
                    <a
                        :href="ARCHES_PROJECT_URL"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {{ $gettext("Arches") }}
                    </a>
                </span>
            </div>
        </div>
    </footer>
</template>

<style scoped>
.landing-footer {
    margin-block-start: auto;
    background: var(--arches-search-footer-bg);
    color: var(--arches-search-footer-text);
    font-size: 1.3rem;
}

.landing-footer a {
    color: inherit;
    text-decoration: none;
}

.landing-footer a:hover,
.landing-footer a:focus-visible {
    color: var(--arches-search-footer-link-hover);
    text-decoration: underline;
    text-underline-offset: 0.3rem;
}

.landing-footer .landing-footer-inner {
    max-inline-size: 120rem;
    margin-inline: auto;
    padding-block-start: 4.8rem;
    padding-inline: 2rem;
}

.landing-footer .landing-footer-main {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: 3.2rem 4rem;
    padding-block-end: 4rem;
}

.landing-footer .landing-footer-organization {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    grid-column: span 2;
}

.landing-footer .landing-footer-brand {
    display: flex;
    align-items: center;
    gap: 1.2rem;
}

.landing-footer .landing-footer-logo {
    flex-shrink: 0;
    max-block-size: 4.4rem;
    max-inline-size: 12rem;
    object-fit: contain;
}

.landing-footer .landing-footer-name {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
}

.landing-footer .landing-footer-name-title {
    color: var(--arches-search-footer-heading);
    font-size: 1.6rem;
    font-weight: 700;
}

.landing-footer .landing-footer-name-subtitle {
    color: var(--arches-search-footer-muted);
    font-size: 1.2rem;
}

.landing-footer .landing-footer-description {
    max-inline-size: 44rem;
    margin: 0;
    line-height: 1.65;
}

.landing-footer .landing-footer-contact {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    font-style: normal;
}

.landing-footer .landing-footer-contact-item {
    display: flex;
    align-items: flex-start;
    gap: 0.8rem;
}

.landing-footer .landing-footer-contact-item .pi {
    padding-block-start: 0.25rem;
    color: var(--arches-search-footer-muted);
    font-size: 1.2rem;
}

.landing-footer .landing-footer-address {
    display: flex;
    flex-direction: column;
}

.landing-footer .landing-footer-column-heading {
    margin-block: 0 1.4rem;
    margin-inline: 0;
    color: var(--arches-search-footer-heading);
    font-size: 1.15rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
}

.landing-footer .landing-footer-links {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.landing-footer .landing-footer-links .pi {
    padding-inline-start: 0.4rem;
    color: var(--arches-search-footer-muted);
    font-size: 0.9rem;
}

.landing-footer .landing-footer-acknowledgement {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.6rem 2.4rem;
    padding-block: 2rem;
    border-block-start: 0.1rem solid var(--arches-search-footer-border);
    color: var(--arches-search-footer-muted);
    font-size: 1.2rem;
    line-height: 1.6;
}

.landing-footer .landing-footer-acknowledgement-text {
    flex: 1 1 40rem;
    margin: 0;
}

.landing-footer .landing-footer-partners {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1.6rem;
    margin: 0;
    padding: 0;
    list-style: none;
}

.landing-footer .landing-footer-partner-logo {
    display: block;
    max-block-size: 3.6rem;
    max-inline-size: 14rem;
    object-fit: contain;
}

.landing-footer .landing-footer-legal {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem 2.4rem;
    padding-block: 1.8rem 2.4rem;
    border-block-start: 0.1rem solid var(--arches-search-footer-border);
    color: var(--arches-search-footer-muted);
    font-size: 1.15rem;
}

.landing-footer .landing-footer-legal-links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem 2rem;
}

.landing-footer .landing-footer-powered-by {
    display: inline-flex;
    gap: 0.4rem;
    margin-inline-start: auto;
}

.landing-footer .landing-footer-powered-by a {
    color: var(--arches-search-footer-text);
    font-weight: 700;
}

.landing-footer .landing-footer-visually-hidden {
    position: absolute;
    inline-size: 0.1rem;
    block-size: 0.1rem;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
}

@media (max-width: 40rem) {
    .landing-footer .landing-footer-organization {
        grid-column: auto;
    }

    .landing-footer .landing-footer-powered-by {
        margin-inline-start: 0;
    }
}
</style>
