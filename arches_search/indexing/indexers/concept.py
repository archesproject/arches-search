from django.db.models import F, Q

from arches.app.datatypes.datatypes import DataTypeFactory, BaseDataType
from arches.app.models.models import Relation, Value
from arches.app.utils.i18n import rank_label
from arches_search.models.models import DateRangeSearch, TermSearch, UUIDSearch

from arches_search.indexing.base import BaseIndexing
from arches_search.utils.term_search.matching import build_label_match_filter
from arches_search.utils.vocabulary_hierarchy import BROADER, expand_hierarchy


class ConceptIndexing(BaseIndexing):
    def __init__(self):
        super().__init__()
        self.datatype: BaseDataType = DataTypeFactory().get_instance("concept")

    def sort_row_filters(self) -> dict:
        """Sort by the preferred label, not by an alternate one."""
        return {"valuetype": "prefLabel"}

    def hierarchy_edges(self):
        return Relation.objects.filter(
            relationtype_id__in=["narrower", "hasTopConcept"]
        ).values_list("conceptfrom_id", "conceptto_id")

    def item_labels(self, item_ids, labels):
        return list(
            Value.objects.filter(
                concept_id__in=item_ids,
                value__in=labels,
                valuetype__category="label",
            ).values_list("concept_id", "value")
        )

    def searchable_items(self, query, limit):
        return list(
            Value.objects.filter(valuetype__category="label", value__icontains=query)
            .exclude(concept__nodetype_id="Collection")
            .values_list("concept_id", "value")[:limit]
        )

    def matching_items(self, query):
        return build_label_match_filter(
            Value.objects.filter(valuetype__category="label").exclude(
                concept__nodetype_id="Collection"
            ),
            "value",
            query,
        ).annotate(
            item_id=F("concept_id"),
            label=F("value"),
            preferred=Q(valuetype_id="prefLabel"),
        )

    def item_paths(self, item_ids, language_code):
        ancestor_ids = expand_hierarchy(self.datatype.datatype_name, BROADER, item_ids)
        parent_ids_by_item_id = {}
        for parent_id, child_id in (
            self.hierarchy_edges()
            .filter(Q(conceptto_id__in=item_ids) | Q(conceptto_id__in=ancestor_ids))
            .order_by("conceptfrom_id")
        ):
            parent_ids_by_item_id.setdefault(child_id, parent_id)

        labels_by_item_id = {}
        for label in Value.objects.filter(
            Q(concept_id__in=item_ids) | Q(concept_id__in=ancestor_ids),
            valuetype__category="label",
        ):
            labels_by_item_id.setdefault(label.concept_id, []).append(label)

        paths = {}
        for item_id in item_ids:
            labels = []
            path_item_id = item_id
            visited_item_ids = set()
            while path_item_id is not None and path_item_id not in visited_item_ids:
                visited_item_ids.add(path_item_id)
                item_labels = labels_by_item_id.get(path_item_id, [])
                best_label = max(
                    item_labels,
                    key=lambda label: rank_label(
                        kind=label.valuetype_id,
                        source_lang=label.language_id,
                        target_lang=language_code,
                    ),
                    default=None,
                )
                labels.append(best_label.value if best_label else str(path_item_id))
                path_item_id = parent_ids_by_item_id.get(path_item_id)
            paths[item_id] = list(reversed(labels))
        return paths

    def index(self, tile, node):
        nodeid = str(node.nodeid)
        document = {"domains": [], "strings": [], "date_ranges": []}
        self.datatype.append_to_document(document, tile.data[nodeid], node, tile)
        search_items = []

        for valueid in self.datatype.get_nodevalues(tile.data[nodeid]):
            concept_value = self.datatype.get_value(valueid)
            string_search = TermSearch(
                node_alias=node.alias,
                tileid_id=tile.tileid,
                resourceinstanceid_id=tile.resourceinstance_id,
                datatype=self.datatype.datatype_name,
                graph_slug=node.graph.slug,
                language=concept_value.language_id or "",
                valuetype=concept_value.valuetype_id,
                value=concept_value.value,
            )
            search_items.append(string_search)

        for concept in document["domains"]:
            if concept["conceptid"] is not None:
                uuid_search = UUIDSearch(
                    node_alias=node.alias,
                    tileid_id=tile.tileid,
                    resourceinstanceid_id=tile.resourceinstance_id,
                    datatype=self.datatype.datatype_name,
                    graph_slug=node.graph.slug,
                    value=concept["conceptid"],
                )
                search_items.append(uuid_search)

        for concept in document["date_ranges"]:
            if (
                concept["date_range"]["gte"] is not None
                and concept["date_range"]["lte"] is not None
            ):
                date_range_search = DateRangeSearch(
                    node_alias=node.alias,
                    tileid_id=tile.tileid,
                    resourceinstanceid_id=tile.resourceinstance_id,
                    datatype=self.datatype.datatype_name,
                    graph_slug=node.graph.slug,
                    start_value=concept["date_range"]["gte"],
                    end_value=concept["date_range"]["lte"],
                )
                search_items.append(date_range_search)

        return search_items
