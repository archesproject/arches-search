import type { GroupPayload } from "@/arches_search/AdvancedSearch/types.ts";
import type { FeatureCollection } from "geojson";

export interface ResourceType {
    id: string | null; // graph id; null = "all types"
    slug: string;
    label: string;
    icon: string;
    description?: string;
}

// Serializable snapshot of every piece of state that defines a search.
// Anything that should round-trip through "save / load search" must live
// here — and therefore on `useSearchFilters`.
export interface SearchDefinition {
    terms: SerializedTerm[];
    queries: Record<string, GroupPayload>;
    graphSlugs: string[];
    mapFilter: FeatureCollection | null;
    sort: SortSpec[];
    includeRelated: boolean;
}

export const TIME_FILTER_QUERY_KEY = "timeFilter";
// The advanced query block is stored in `queries` under this key, beside the
// keys Simple Search's own filters use.
export const ADVANCED_QUERY_KEY = "advancedQuery";

export const TERM_KIND_CONTROLLED_TERM = "controlled-term";
export const TERM_KIND_RECORD = "record";

export type TermKind =
    | typeof TERM_KIND_CONTROLLED_TERM
    | typeof TERM_KIND_RECORD;

export interface SerializedTerm {
    id: string;
    text: string;
    inverted: boolean;
    termKind?: TermKind;
    itemId?: string;
    datatype?: string;
    icon?: string;
    options?: Record<string, unknown>;
}

export interface SearchRequestTerm {
    type: "string" | typeof TERM_KIND_CONTROLLED_TERM;
    text: string;
    inverted: boolean;
    itemId?: string;
    datatype?: string;
}

export interface TermSuggestion {
    id: number | string;
    datatype: string;
    text: string;
    item_id?: string;
    controlled_term?: boolean;
    additional_info?: Record<string, unknown>;
    resourceinstanceid?: string;
    graph_icon?: string;
    graph_name?: string;
}

export const TERM_FILTER_KEY = "termfilter";

export const SEARCH_RESULTS_SOURCE = "arches-search-results";
export const SEARCH_RESULTS_SOURCE_LAYER = "search-results";

export const ACTIVE_FILTER_KIND_TERM = "term";
export const ACTIVE_FILTER_KIND_RESOURCE_TYPE = "resource-type";
export const ACTIVE_FILTER_KIND_TIME = "time";
export const ACTIVE_FILTER_KIND_MAP = "map";
export const ACTIVE_FILTER_KIND_ATTRIBUTE = "attribute";

export type ActiveFilterKind =
    | typeof ACTIVE_FILTER_KIND_TERM
    | typeof TERM_KIND_CONTROLLED_TERM
    | typeof TERM_KIND_RECORD
    | typeof ACTIVE_FILTER_KIND_RESOURCE_TYPE
    | typeof ACTIVE_FILTER_KIND_TIME
    | typeof ACTIVE_FILTER_KIND_MAP
    | typeof ACTIVE_FILTER_KIND_ATTRIBUTE;

export interface ActiveFilter {
    id: string;
    text: string;
    clear: () => void;
    inverted: boolean;
    toggleInverted?: () => void;
    kind: ActiveFilterKind;
    category: string;
    icon: string;
    onEdit?: () => void;
    options?: Record<string, unknown>;
    // Set when the filter is kept but not sent with the search; says why.
    inactiveNote?: string;
}

export const RESULTS_SORT_RELEVANCE = "relevance";
export const RESULTS_SORT_NAME = "name";
export const RESULTS_SORT_CREATED_TIME = "createdTime";
export const RESULTS_SORT_NODE_PREFIX = "node:";

export type ResultsSortDirection = "asc" | "desc";

export type NodeSortField = `${string}${string}`;

export type ResultsSortField =
    | typeof RESULTS_SORT_RELEVANCE
    | typeof RESULTS_SORT_NAME
    | typeof RESULTS_SORT_CREATED_TIME
    | NodeSortField;

export interface SortOption {
    label: string;
    value: string;
}

export interface NodeFilterConfigResponse {
    graph_id: string;
    graph_slug: string;
    slug: string;
    nodes: NodeFilterConfigNode[];
}

export interface NodeFilterConfigNode {
    node_id: string;
    node_alias: string;
    nodegroup_id: string;
    label: string;
    datatype: string;
    config: Record<string, unknown> | null;
    sortorder: number;
    filterable: boolean;
    sortable: boolean;
}

export type SortSpec =
    | { type: "primary_name"; direction: ResultsSortDirection }
    | { type: "created_time"; direction: ResultsSortDirection }
    | { type: "RESOURCE_FIELD"; field: string; direction: ResultsSortDirection }
    | {
          type: "NODE";
          graph_slug: string;
          node_alias: string;
          direction: ResultsSortDirection;
      };

export type ResourceFieldKind =
    | "USER"
    | "CHOICE"
    | "BOOLEAN"
    | "DATE"
    | "ID"
    | "TEXT";

export interface ResourceFieldChoice {
    value: string;
    label: string;
}

export interface ResourceFieldMetadata {
    field: string;
    label: string;
    kind: ResourceFieldKind;
    operators: string[];
    is_groupable: boolean;
    is_user_relation: boolean;
    choices?: ResourceFieldChoice[];
}

export interface DateRangeFilter {
    from: string;
    to: string;
}

export interface ResourceFieldFilter {
    field: string;
    operator: string;
    operands?: unknown[];
}

// The Saved searches panel's tabs: save this search, mine, shared with me
export type SavedSearchPanelTab = "save" | "mine" | "shared";

export interface SavedSearch {
    savedsearchid: string;
    name: string;
    description: string;
    query_definition: Record<string, unknown>;
    created_at: string;
    creator: {
        id: number;
        username: string;
    };
}

/** How many matches have a location the user can see, and the box around
 * them as [west, south, east, north] in degrees (null when none do). */
export interface LocationSummary {
    located_count: number;
    bounds: [number, number, number, number] | null;
}

// Where the results' location summary is: not asked for yet for the current
// results, on its way, in, or not available (past the server's time limit, or
// the request failed)
export const LOCATION_SUMMARY_IDLE = "idle";
export const LOCATION_SUMMARY_LOADING = "loading";
export const LOCATION_SUMMARY_LOADED = "loaded";
export const LOCATION_SUMMARY_UNAVAILABLE = "unavailable";
export type LocationSummaryStatus =
    | typeof LOCATION_SUMMARY_IDLE
    | typeof LOCATION_SUMMARY_LOADING
    | typeof LOCATION_SUMMARY_LOADED
    | typeof LOCATION_SUMMARY_UNAVAILABLE;

export interface SearchMVTContext {
    context_id: string;
}

/** The parts of a saved search an update can change; others are kept. */
export interface SavedSearchChanges {
    name?: string;
    description?: string;
    query_definition?: SearchDefinition;
}

export interface ExportFormat {
    slug: string;
    name: string;
    description: string;
    offersExportConceptsAs: boolean;
}

export const EXPORT_CONCEPTS_AS_LABELS = "labels";
export const EXPORT_CONCEPTS_AS_UUIDS = "uuids";

export type ExportConceptsAs =
    | typeof EXPORT_CONCEPTS_AS_LABELS
    | typeof EXPORT_CONCEPTS_AS_UUIDS;

export interface ExportRequest {
    format: string;
    filename: string;
    exportConceptsAs: ExportConceptsAs;
}

export const EXPORT_STATE_IDLE = "idle";
export const EXPORT_STATE_PENDING = "pending";

export type ExportState =
    | typeof EXPORT_STATE_IDLE
    | typeof EXPORT_STATE_PENDING;
