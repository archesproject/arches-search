import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadAllResourcesTileUrl } from "@/arches_search/SearchLanding/components/MapTab/all-resources-tiles.ts";

const apiMocks = vi.hoisted(() => ({
    getGraphs: vi.fn(),
    createSearchMVTContext: vi.fn(),
}));

vi.mock("@/arches_search/AdvancedSearch/api.ts", () => ({
    getGraphs: apiMocks.getGraphs,
}));

vi.mock("@/arches_search/SimpleSearch/api.ts", () => ({
    createSearchMVTContext: apiMocks.createSearchMVTContext,
    searchMVTTileUrl: (contextId: string) => `/mvt/${contextId}/{z}/{x}/{y}`,
}));

describe("loadAllResourcesTileUrl", () => {
    beforeEach(() => {
        apiMocks.getGraphs.mockReset();
        apiMocks.createSearchMVTContext.mockReset();
    });

    it("searches every active resource model and returns its tiles", async () => {
        apiMocks.getGraphs.mockResolvedValue([
            { slug: "place", isresource: true, is_active: true },
            { slug: "person", isresource: true, is_active: true },
            { slug: "draft_model", isresource: true, is_active: false },
            { slug: "branch", isresource: false, is_active: true },
        ]);
        apiMocks.createSearchMVTContext.mockResolvedValue({
            context_id: "context-1",
        });

        await expect(loadAllResourcesTileUrl()).resolves.toBe(
            "/mvt/context-1/{z}/{x}/{y}",
        );
        expect(apiMocks.createSearchMVTContext).toHaveBeenCalledWith({
            graphSlugs: ["place", "person"],
        });
    });

    it("passes on a failure to make the search's tiles", async () => {
        apiMocks.getGraphs.mockResolvedValue([]);
        apiMocks.createSearchMVTContext.mockRejectedValue(new Error("Bad"));

        await expect(loadAllResourcesTileUrl()).rejects.toThrow("Bad");
    });
});
