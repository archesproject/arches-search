import { definePreset } from "@openvue/themes";
// eslint-disable-next-line
// @ts-ignore: This is a workaround for OpenVue theme import issues after v1.20
import Aura from "@openvue/themes/aura";

import { compileGlobalCss } from "@/arches_modular_reports/utils.ts";

const cssOverrides = {
    ":root": {
        "--arches-search-radius-pill": "10rem",

        "--arches-search-page-bg": "#f6f7f9",
        "--arches-search-card-bg": "#ffffff",

        "--arches-search-chip-search-bg": "#f1f5f9",
        "--arches-search-chip-search-border": "#cbd5e1",
        "--arches-search-chip-search-text": "#334155",

        "--arches-search-node-group-bg": "var(--p-surface-50)",
        "--arches-search-node-group-hover-bg": "var(--p-surface-100)",
        "--arches-search-node-type-filter-bg": "var(--p-surface-100)",

        "--arches-search-highlight-bg": "#e0f2fe",
        "--arches-search-highlight-text": "#0369a1",

        "--arches-search-live-bg": "#dcfce7",
        "--arches-search-live-text": "#15803d",

        "--arches-search-filter-resource-type-bg": "var(--p-primary-50)",
        "--arches-search-filter-resource-type-border": "var(--p-primary-300)",
        "--arches-search-filter-resource-type-text": "var(--p-primary-700)",

        "--arches-search-filter-time-bg": "#fef3c7",
        "--arches-search-filter-time-border": "#fcd34d",
        "--arches-search-filter-time-text": "#92400e",

        "--arches-search-filter-map-bg": "#eff6ff",
        "--arches-search-filter-map-border": "#93c5fd",
        "--arches-search-filter-map-text": "#1d4ed8",

        "--arches-search-filter-attribute-bg": "#f5f3ff",
        "--arches-search-filter-attribute-border": "#c4b5fd",
        "--arches-search-filter-attribute-text": "#5b21b6",

        "--arches-search-filter-controlled-term-bg": "#f5f3ff",
        "--arches-search-filter-controlled-term-border": "#c4b5fd",
        "--arches-search-filter-controlled-term-text": "#5b21b6",

        "--arches-search-filter-record-bg": "#f0fdf4",
        "--arches-search-filter-record-border": "#86efac",
        "--arches-search-filter-record-text": "#15803d",

        "--arches-search-filter-related-bg": "#fff7ed",
        "--arches-search-filter-related-text": "#c2410c",

        "--arches-search-sec-btn-hover-bg": "#e2e8f0",
        "--arches-search-sec-btn-text": "#475569",
        // The edge of an icon-only button on a card: at least 3:1 against the
        // card, as WCAG 2.2 asks of the parts that show a control is there
        "--arches-search-icon-btn-border": "var(--p-surface-500)",
        // The map draws read-only shapes in its drawing library's default
        // teal, whatever the theme; legends naming those shapes match it
        "--arches-search-map-query-area": "#3bb2d0",
        // A step lighter than --p-text-color (surface 700), for a title that
        // sits under a more prominent line of text.
        "--arches-search-subdued-title-text": "var(--p-surface-600)",
        "--arches-search-chip-border": "#cbd5e1",

        "--arches-search-card-border": "#e2e8f0",
        // Pre-blue-theme primary (teal 500), kept for the result card hover.
        "--arches-search-card-hover-border": "#0d9488",
        "--arches-search-card-shadow":
            "0 0.1rem 0.3rem rgba(0, 0, 0, 0.06), 0 0.1rem 0.2rem rgba(0, 0, 0, 0.04)",
        "--arches-search-card-shadow-hover": "0 0.6rem 2rem rgba(0, 0, 0, 0.1)",
        "--arches-search-item-hover-shadow":
            "0 0.1rem 0.3rem rgba(0, 0, 0, 0.08)",
        "--arches-search-chip-hover-shadow": "0 0 0 0.2rem rgba(0, 0, 0, 0.08)",
        "--arches-search-overlay-shadow":
            "0 0.8rem 2.4rem rgba(0, 0, 0, 0.12), 0 0.2rem 0.6rem rgba(0, 0, 0, 0.07)",
        "--arches-search-floating-header-shadow":
            "0 0.4rem 1.6rem rgba(0, 0, 0, 0.16)",
        "--arches-search-map-panel-shadow":
            "-0.4rem 0 1.6rem rgba(0, 0, 0, 0.2)",
        "--arches-search-typeahead-overlay-max-width": "48rem",
        "--arches-search-primary-muted-bg":
            "color-mix(in srgb, var(--p-primary-color) 10%, transparent)",

        "--arches-search-model-card-radius": "0.4rem",
        "--arches-search-model-icon-radius": "0.9rem",
        "--arches-search-model-icon-text": "#ffffff",
        "--arches-search-model-icon-color-1": "#f97316",
        "--arches-search-model-icon-color-2": "#06b6d4",
        "--arches-search-model-icon-color-3": "#8b5cf6",
        "--arches-search-model-icon-color-4": "#ec4899",
        "--arches-search-model-icon-color-5": "#f59e0b",
        "--arches-search-model-icon-color-6": "#0d9488",
        "--arches-search-model-icon-color-7": "#6366f1",
        "--arches-search-model-icon-color-8": "#84cc16",

        "--arches-search-hero-gradient":
            "linear-gradient(145deg, #0c1520 0%, #162032 45%, #1a2540 75%, #0c1a3a 100%)",
        "--arches-search-hero-dot-grid":
            "radial-gradient(rgba(255, 255, 255, 0.055) 0.1rem, transparent 0.1rem)",
        "--arches-search-hero-dot-grid-size": "3.2rem 3.2rem",
        "--arches-search-hero-glow":
            "radial-gradient(circle, color-mix(in srgb, var(--p-primary-500) 22%, transparent) 0%, transparent 65%)",
        "--arches-search-hero-glow-size": "48rem",
        "--arches-search-hero-glow-offset": "-8rem",
        "--arches-search-hero-eyebrow-bg":
            "color-mix(in srgb, var(--p-primary-500) 18%, transparent)",
        "--arches-search-hero-eyebrow-border":
            "color-mix(in srgb, var(--p-primary-500) 35%, transparent)",
        "--arches-search-hero-eyebrow-text": "var(--p-primary-200)",
        "--arches-search-hero-title-text": "#ffffff",
        "--arches-search-hero-subtitle-text": "rgba(255, 255, 255, 0.56)",
        "--arches-search-hero-search-bg": "rgba(255, 255, 255, 0.97)",
        "--arches-search-hero-search-radius": "3.6rem",
        "--arches-search-hero-search-shadow":
            "0 1.2rem 4rem rgba(0, 0, 0, 0.3), 0 0 0 0.1rem rgba(255, 255, 255, 0.2)",
        "--arches-search-hero-search-btn-font-size": "1.4rem",
        "--arches-search-hero-search-btn-font-weight": "600",
        "--arches-search-hero-hint-text": "rgba(255, 255, 255, 0.44)",
        "--arches-search-hero-hint-text-hover": "rgba(255, 255, 255, 0.78)",
        "--arches-search-hero-toggle-border": "rgba(255, 255, 255, 0.14)",
        "--arches-search-hero-toggle-bg": "rgba(255, 255, 255, 0.08)",
        "--arches-search-hero-toggle-bg-hover": "rgba(255, 255, 255, 0.16)",
        "--arches-search-hero-toggle-text": "rgba(255, 255, 255, 0.7)",

        "--arches-search-query-builder-bg": "var(--p-surface-50)",
        "--arches-search-query-add-button-bg": "var(--p-form-field-background)",
        "--arches-search-query-toggle-bg": "var(--p-surface-100)",
        "--arches-search-query-toggle-checked-bg": "var(--p-surface-0)",
        "--arches-search-query-builder-border": "var(--p-content-border-color)",
        "--arches-search-query-builder-word": "var(--p-primary-color)",
        "--arches-search-query-builder-max-height": "45%",
        "--arches-search-logic-and-bg": "#e0f2fe",
        "--arches-search-logic-and-text": "#0369a1",
        "--arches-search-logic-or-bg": "#fef3c7",
        "--arches-search-logic-or-text": "#92400e",
        "--arches-search-query-group-0-bg": "var(--p-primary-50)",
        "--arches-search-query-group-0-border": "var(--p-primary-300)",
        "--arches-search-query-group-0-header":
            "color-mix(in srgb, var(--p-primary-300) 18%, transparent)",
        "--arches-search-query-group-1-bg": "#f0f9ff",
        "--arches-search-query-group-1-border": "#7dd3fc",
        "--arches-search-query-group-1-header": "rgba(125, 211, 252, 0.18)",
        "--arches-search-query-group-2-bg": "#fdf4ff",
        "--arches-search-query-group-2-border": "#d8b4fe",
        "--arches-search-query-group-2-header": "rgba(216, 180, 254, 0.18)",
        "--arches-search-query-related-bg": "#eef2ff",
        "--arches-search-query-related-border": "#6366f1",
        "--arches-search-query-related-header": "rgba(99, 102, 241, 0.14)",
        "--arches-search-query-related-accent": "#6366f1",
        "--arches-search-query-negate-bg": "#fee2e2",
        "--arches-search-query-negate-border": "#fca5a5",
        "--arches-search-query-negate-text": "#b91c1c",
        "--arches-search-query-model-pill-bg": "#e2e8f0",
        // Aura's warn message text (yellow 600) is 2.8:1 on its own amber
        // background; yellow 800 reaches 6.6:1 (WCAG 2.2 AA needs 4.5:1).
        "--arches-search-warn-message-text": "var(--p-yellow-800)",
        // A warning drawn outside a Message component, which defines its own
        "--arches-search-warn-bg": "var(--p-yellow-50)",
        "--arches-search-warn-border": "var(--p-yellow-500)",

        // Saved search cards on the search landing page
        "--arches-search-saved-search-dynamic-icon-bg": "var(--p-green-600)",
        "--arches-search-saved-search-snapshot-icon-bg": "var(--p-surface-500)",
        "--arches-search-saved-search-match-bg": "var(--p-yellow-200)",
        "--arches-search-saved-search-delete-bg": "var(--p-red-50)",
        "--arches-search-saved-search-delete-text": "var(--p-red-600)",
        // Red text on the delete background: red-600 is 4.41:1 on red-50, under
        // WCAG AA; red-700 is 5.91:1
        "--arches-search-saved-search-delete-hover-text": "var(--p-red-700)",

        // Search landing page footer: dark in both themes, like the hero
        "--arches-search-footer-bg": "#0c1520",
        "--arches-search-footer-border": "rgba(255, 255, 255, 0.09)",
        "--arches-search-footer-heading": "#ffffff",
        "--arches-search-footer-text": "rgba(255, 255, 255, 0.72)",
        "--arches-search-footer-muted": "rgba(255, 255, 255, 0.52)",
        "--arches-search-footer-link-hover": "#ffffff",
    },
    ".p-theme-dark": {
        "--arches-search-page-bg": "var(--p-surface-950)",
        "--arches-search-card-bg": "var(--p-surface-900)",

        "--arches-search-chip-search-bg": "var(--p-surface-800)",
        "--arches-search-chip-search-border": "var(--p-surface-700)",
        "--arches-search-chip-search-text": "var(--p-surface-300)",

        "--arches-search-node-group-bg": "var(--p-surface-800)",
        "--arches-search-node-group-hover-bg": "var(--p-surface-700)",
        "--arches-search-node-type-filter-bg": "var(--p-surface-950)",

        "--arches-search-highlight-bg": "#082f49",
        "--arches-search-highlight-text": "#7dd3fc",

        "--arches-search-live-bg": "#052e16",
        "--arches-search-live-text": "#4ade80",

        "--arches-search-saved-search-dynamic-icon-bg": "var(--p-green-700)",
        "--arches-search-saved-search-snapshot-icon-bg": "var(--p-surface-600)",
        "--arches-search-saved-search-match-bg": "var(--p-yellow-800)",
        "--arches-search-saved-search-delete-bg":
            "color-mix(in srgb, var(--p-red-500) 14%, transparent)",
        "--arches-search-saved-search-delete-text": "var(--p-red-400)",
        // 5.70:1 on the dark delete background
        "--arches-search-saved-search-delete-hover-text": "var(--p-red-400)",

        "--arches-search-footer-bg": "#000814",

        "--arches-search-filter-resource-type-bg": "var(--p-primary-950)",
        "--arches-search-filter-resource-type-border": "var(--p-primary-700)",
        "--arches-search-filter-resource-type-text": "var(--p-primary-300)",

        "--arches-search-filter-time-bg": "#2d1f07",
        "--arches-search-filter-time-border": "#a16207",
        "--arches-search-filter-time-text": "#fde68a",

        "--arches-search-filter-map-bg": "#082030",
        "--arches-search-filter-map-border": "#1d4ed8",
        "--arches-search-filter-map-text": "#93c5fd",

        "--arches-search-filter-attribute-bg": "#2d1049",
        "--arches-search-filter-attribute-border": "#7c3aed",
        "--arches-search-filter-attribute-text": "#c4b5fd",

        "--arches-search-filter-controlled-term-bg": "#2d1049",
        "--arches-search-filter-controlled-term-border": "#7c3aed",
        "--arches-search-filter-controlled-term-text": "#c4b5fd",

        "--arches-search-filter-record-bg": "#052e16",
        "--arches-search-filter-record-border": "#16a34a",
        "--arches-search-filter-record-text": "#4ade80",

        "--arches-search-filter-related-bg": "#2d1700",
        "--arches-search-filter-related-text": "#fb923c",

        "--arches-search-sec-btn-hover-bg": "var(--p-surface-700)",

        "--arches-search-sec-btn-text": "var(--p-surface-400)",
        "--arches-search-icon-btn-border": "var(--p-surface-500)",
        // The map draws read-only shapes in its drawing library's default
        // teal, whatever the theme; legends naming those shapes match it
        "--arches-search-map-query-area": "#3bb2d0",
        // A step dimmer than --p-text-color (surface 0)
        "--arches-search-subdued-title-text": "var(--p-surface-300)",

        "--arches-search-chip-border": "var(--p-surface-800)",

        "--arches-search-card-border": "#1e293b",
        // Pre-blue-theme dark primary (teal 400).
        "--arches-search-card-hover-border": "#3ba89f",
        "--arches-search-card-shadow":
            "0 0.1rem 0.3rem rgba(0, 0, 0, 0.3), 0 0.1rem 0.2rem rgba(0, 0, 0, 0.2)",
        "--arches-search-card-shadow-hover": "0 0.6rem 2rem rgba(0, 0, 0, 0.5)",
        "--arches-search-item-hover-shadow":
            "0 0.1rem 0.3rem rgba(0, 0, 0, 0.4)",
        "--arches-search-chip-hover-shadow": "0 0 0 0.2rem rgba(0, 0, 0, 0.4)",
        "--arches-search-overlay-shadow":
            "0 0.8rem 2.4rem rgba(0, 0, 0, 0.6), 0 0.2rem 0.6rem rgba(0, 0, 0, 0.35)",
        "--arches-search-primary-muted-bg":
            "color-mix(in srgb, var(--p-primary-color) 14%, transparent)",

        "--arches-search-query-builder-bg": "var(--p-surface-950)",
        "--arches-search-query-add-button-bg": "var(--p-surface-900)",
        "--arches-search-query-toggle-bg": "var(--p-surface-800)",
        "--arches-search-query-toggle-checked-bg": "var(--p-surface-700)",
        "--arches-search-query-builder-border": "var(--p-content-border-color)",
        "--arches-search-logic-and-bg": "#082f49",
        "--arches-search-logic-and-text": "#7dd3fc",
        "--arches-search-logic-or-bg": "#2d1f07",
        "--arches-search-logic-or-text": "#fde68a",
        "--arches-search-query-group-0-bg": "var(--p-primary-950)",
        "--arches-search-query-group-0-border": "var(--p-primary-700)",
        "--arches-search-query-group-0-header":
            "color-mix(in srgb, var(--p-primary-700) 22%, transparent)",
        "--arches-search-query-group-1-bg": "#082030",
        "--arches-search-query-group-1-border": "#0284c7",
        "--arches-search-query-group-1-header": "rgba(2, 132, 199, 0.22)",
        "--arches-search-query-group-2-bg": "#2d1049",
        "--arches-search-query-group-2-border": "#9333ea",
        "--arches-search-query-group-2-header": "rgba(147, 51, 234, 0.22)",
        "--arches-search-query-related-bg": "#1e1b4b",
        "--arches-search-query-related-border": "#6366f1",
        "--arches-search-query-related-header": "rgba(99, 102, 241, 0.24)",
        "--arches-search-query-related-accent": "#818cf8",
        "--arches-search-query-negate-bg": "#450a0a",
        "--arches-search-query-negate-border": "#b91c1c",
        "--arches-search-query-negate-text": "#fca5a5",
        "--arches-search-query-model-pill-bg": "#1e293b",
        // Aura's dark warn text (yellow 500) already passes at 8.3:1.
        "--arches-search-warn-message-text": "var(--p-yellow-500)",
        "--arches-search-warn-bg": "var(--p-yellow-950)",
        "--arches-search-warn-border": "var(--p-yellow-700)",

        "--arches-search-hero-search-bg": "rgba(17, 24, 39, 0.97)",
        "--arches-search-hero-search-shadow":
            "0 1.2rem 4rem rgba(0, 0, 0, 0.5), 0 0 0 0.1rem rgba(255, 255, 255, 0.08)",
    },
};

// Matches createVueApplication()'s darkModeSelector-derived localStorage key
// convention (arches_vue_components/application/create-vue-application.ts),
// so a toggle here stays in sync with the class applied at app boot.
export const DARK_MODE_CLASS = "p-theme-dark";
export const DARK_MODE_STORAGE_KEY = `arches.${DARK_MODE_CLASS}`;

// TODO: when dropping support for 7.6, just import from arches 8.
const DEFAULT_THEME = {
    theme: {
        // preset: ArchesPreset,
        options: {
            prefix: "p",
            darkModeSelector: `.${DARK_MODE_CLASS}`,
            // darkModeSelector: ":root",
            cssLayer: false,
        },
    },
};

// TODO: when dropping support for 7.6, extend ArchesPreset.
const ArchesSearchPreset = definePreset(Aura, {
    extend: {
        archesSearch: {
            fontSize: "1.6rem",
        },
    },
    // Same primary palette and dark-mode surfaces as the modular reports
    // theme (arches_modular_reports/report_themes/default_theme.ts), so search
    // and reports share one blue look.
    semantic: {
        primary: {
            50: "#f0f2f8",
            100: "#dfe4f0",
            200: "#bfc8e1",
            300: "#93a2cd",
            400: "#6278b6",
            500: "#3552a2",
            600: "#1d3d96",
            700: "#092c8d",
            800: "#072371",
            900: "#061c5a",
            950: "#04143f",
        },
        colorScheme: {
            light: {
                primary: {
                    color: "{primary.700}",
                    contrastColor: "#ffffff",
                    hoverColor: "{primary.800}",
                    activeColor: "{primary.900}",
                },
            },
            dark: {
                primary: {
                    color: "{primary.300}",
                    contrastColor: "{surface.900}",
                    hoverColor: "{primary.200}",
                    activeColor: "{primary.100}",
                },
                surface: {
                    0: "#ffffff",
                    50: "{slate.50}",
                    100: "{slate.100}",
                    200: "{slate.200}",
                    300: "{slate.300}",
                    400: "{slate.400}",
                    500: "{slate.500}",
                    600: "{slate.600}",
                    700: "{slate.700}",
                    800: "{slate.800}",
                    900: "{slate.900}",
                    950: "{slate.950}",
                },
            },
        },
    },
    css: compileGlobalCss(cssOverrides),
    components: {},
});

export default {
    theme: {
        ...DEFAULT_THEME.theme,
        preset: ArchesSearchPreset,
    },
};
