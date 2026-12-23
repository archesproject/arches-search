export type RelationshipDirection = "outgoing" | "incoming";

export interface ResourceModel {
    id: string;
    name: string;
    color: string | null;
    icon: string | null;
}

// One row of the summary: every relationship of one type, in one direction,
// between the resource and resources of one model.
export interface RelationshipSummaryRow {
    id: string;
    direction: RelationshipDirection;
    relationship_type_id: string;
    // Worded from the resource's side, so incoming rows carry the inverse label
    relationship_type_label: string;
    related_model: ResourceModel;
    count: number;
}

export interface RelationshipSummary {
    resource_id: string;
    resource_model: ResourceModel | null;
    rows: RelationshipSummaryRow[];
}

// A resource picked in the search results to look at the relationships of
export interface SelectedResource {
    id: string;
    title: string;
}

// The summary rows of one resource that the graph should draw
export interface RowSelection {
    resource_id: string;
    row_ids: string[];
}

export interface GraphNode {
    id: string;
    name: string;
    model: ResourceModel;
    is_seed: boolean;
    related_count: number;
    on_path: boolean;
}

export interface GraphEdge {
    id: string;
    source: string;
    target: string;
    relationship_type_id: string;
    relationship_type_label: string;
    // The relationship as worded from the target's side; empty if not recorded
    inverse_relationship_type_id: string;
    inverse_relationship_type_label: string;
    notes: string;
    on_path: boolean;
}

export interface RelationshipGraphData {
    nodes: GraphNode[];
    edges: GraphEdge[];
    // Whether a node or edge limit left out part of the selection
    truncated: boolean;
    node_limit: number;
    edge_limit: number;
}

// A relationship between the two resources being compared, worded from the
// first one's side
export interface PathRelationship {
    id: string;
    direction: RelationshipDirection;
    relationship_type_id: string;
    relationship_type_label: string;
    // Worded from the `to` resource's side, as it points that way and has no
    // inverse to word it from the `from` resource's
    is_reversed: boolean;
}

export interface RelationshipPath {
    from_resource_id: string;
    to_resource_id: string;
    direct_relationships: PathRelationship[];
    direct_relationships_truncated: boolean;
    // Null when no chain of at most max_hops relationships was found
    hops: number | null;
    relationship_ids: string[];
    path_count: number;
    paths_truncated: boolean;
    max_hops: number;
    // The search gave up on its size rather than on the distance
    limit_reached: boolean;
}

// A resource on the far end of a relationship that a summary row counted
export interface RelatedResource {
    relationship_id: string;
    resource_id: string;
    name: string;
}

export interface RelatedResourcesPage {
    resources: RelatedResource[];
    // Where the next page starts, or null on the last page
    next_offset: number | null;
}
