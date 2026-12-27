import { getGraphs } from "@/arches_search/AdvancedSearch/api.ts";
import {
    createSearchMVTContext,
    searchMVTTileUrl,
} from "@/arches_search/SimpleSearch/api.ts";

import type { GraphModel } from "@/arches_search/AdvancedSearch/types.ts";

// The vector tiles of a search with no filters across every searchable
// model, so the landing map shows what there is to find the way search
// results are shown. The search API needs the models spelled out.
export async function loadAllResourcesTileUrl(): Promise<string> {
    const graphs: GraphModel[] = await getGraphs();
    const graphSlugs = graphs
        .filter((graph) => graph.isresource && graph.is_active)
        .map((graph) => graph.slug);
    const context = await createSearchMVTContext({ graphSlugs });
    return searchMVTTileUrl(context.context_id);
}
