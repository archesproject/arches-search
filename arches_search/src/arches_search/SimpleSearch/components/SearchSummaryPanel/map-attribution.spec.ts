import { describe, expect, it } from "vitest";

import {
    parseAttributions,
    readMapAttributions,
} from "@/arches_search/SimpleSearch/components/SearchSummaryPanel/map-attribution.ts";

import type { Map as MaplibreMap } from "maplibre-gl";

function makeMap(
    layers: { source?: string; visibility?: string }[],
    attributions: Record<string, string | undefined>,
): MaplibreMap {
    return {
        getStyle: () => ({
            layers: layers.map((layer, index) => ({
                id: `layer-${index}`,
                ...(layer.source ? { source: layer.source } : {}),
                layout: { visibility: layer.visibility ?? "visible" },
            })),
        }),
        getSource: (sourceId: string) =>
            sourceId in attributions
                ? { attribution: attributions[sourceId] }
                : undefined,
    } as unknown as MaplibreMap;
}

describe("readMapAttributions", () => {
    it("reads the credits of sources that visible layers draw from", () => {
        const map = makeMap(
            [
                { source: "basemap" },
                { source: "basemap" },
                { source: "hidden", visibility: "none" },
                { source: "results" },
                {},
            ],
            {
                basemap: " © Basemap ",
                hidden: "© Hidden",
                results: undefined,
            },
        );

        expect(readMapAttributions(map)).toEqual(["© Basemap"]);
    });

    it("drops a credit two sources share", () => {
        const map = makeMap([{ source: "roads" }, { source: "labels" }], {
            roads: "© Same",
            labels: "© Same",
        });

        expect(readMapAttributions(map)).toEqual(["© Same"]);
    });
});

describe("parseAttributions", () => {
    it("keeps text and http links, in order", () => {
        expect(
            parseAttributions([
                '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a>',
                'Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
            ]),
        ).toEqual([
            { text: "OpenFreeMap", href: "https://openfreemap.org/" },
            { text: " © ", href: null },
            { text: "OpenMapTiles", href: "https://www.openmaptiles.org/" },
            { text: " Data from ", href: null },
            {
                text: "OpenStreetMap",
                href: "https://www.openstreetmap.org/copyright",
            },
        ]);
    });

    it("keeps a space that sits alone between two links", () => {
        expect(
            parseAttributions([
                '<a href="https://a.example">A</a> <a href="https://b.example">© B</a>',
            ]),
        ).toEqual([
            { text: "A", href: "https://a.example/" },
            { text: " ", href: null },
            { text: "© B", href: "https://b.example/" },
        ]);
    });

    it("turns other markup and unsafe links into plain text", () => {
        expect(
            parseAttributions([
                '<b>Tiles</b> <a href="javascript:alert(1)">bad</a><img src="x" onerror="alert(1)">',
            ]),
        ).toEqual([{ text: "Tiles bad", href: null }]);
    });

    it("gives nothing for no credits", () => {
        expect(parseAttributions([])).toEqual([]);
    });
});
