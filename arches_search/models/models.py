import uuid

from django.contrib.gis.db.models import GeometryField
from django.db import models
from django.db.models import F
from django.contrib.postgres.indexes import GinIndex, GistIndex
from django.contrib.postgres.search import SearchVectorField
from django.contrib.contenttypes.models import ContentType
from django.utils.translation import gettext_lazy as _
from django.utils.translation import get_language, get_language_info
from arches.app.models.fields.i18n import I18n_TextField
from django.contrib.postgres.search import SearchVector
from django.conf import settings


class SearchFacet(models.Model):
    """
    An operator, and how it compiles to an ORM predicate.

    Shared by the concrete facet models: AdvancedSearchFacet, which targets tile
    values and is keyed by datatype, and ResourceFieldFacet, which targets a
    column on the resource itself and is keyed by Django field class. Both are
    consumed the same way, since PredicateBuilder only reads what is declared
    here.
    """

    id = models.AutoField(primary_key=True)
    label = I18n_TextField()
    operator = models.CharField(max_length=50)
    arity = models.PositiveSmallIntegerField(default=0)
    param_formats = models.JSONField(default=list, blank=True)
    orm_template = models.CharField(max_length=255, blank=True)
    is_orm_template_negated = models.BooleanField(default=False)
    sortorder = models.PositiveSmallIntegerField()

    class Meta:
        abstract = True


class AdvancedSearchFacet(SearchFacet):
    datatype = models.ForeignKey(
        "models.DDataType",
        on_delete=models.CASCADE,
        db_column="datatypeid",
        verbose_name=_("Data Type"),
        help_text=_("The data type to which the advanced search facet applies."),
    )
    filter_field = models.CharField(
        max_length=100,
        blank=True,
        default="",
        verbose_name=_("Filter field"),
        help_text=_(
            "Name of a field on the target search model used to further filter rows "
            "based on operand metadata (e.g. 'language' for locale-keyed string operands). "
            "Empty means no additional filtering."
        ),
    )
    target_search_model = models.ForeignKey(
        ContentType,
        on_delete=models.PROTECT,
        verbose_name=_("Target Search Model"),
        help_text=_("The concrete search-table model this facet should query against."),
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["datatype", "operator", "target_search_model"],
                name="unique_operator_per_datatype_and_model",
            ),
            models.UniqueConstraint(
                fields=["datatype", "sortorder", "target_search_model"],
                name="unique_sortorder_per_datatype_and_model",
            ),
        ]

    def serialize(self, fields=None, exclude=None, **kwargs):
        data = {
            "id": self.id,
            "arity": self.arity,
            "datatype_id": self.datatype_id,
            "label": self.label,
            "operator": self.operator,
            "param_formats": self.param_formats,
            "sortorder": self.sortorder,
            "orm_template": self.orm_template,
            "is_orm_template_negated": self.is_orm_template_negated,
            "filter_field": self.filter_field,
            "target_search_model_id": self.target_search_model_id,
        }

        if fields is not None:
            data = {key: value for key, value in data.items() if key in fields}

        if exclude is not None:
            data = {key: value for key, value in data.items() if key not in exclude}

        return data

    @property
    def target_model_class(self):
        if self.target_search_model_id is None:
            return None
        return self.target_search_model.model_class()

    def filter_rows(self, rows, resolved_filter_value):
        if not self.filter_field or resolved_filter_value is None:
            return rows
        return rows.filter(**{self.filter_field: resolved_filter_value})


class ResourceFieldFacet(SearchFacet):
    field_class = models.CharField(
        max_length=255,
        verbose_name=_("Field Class"),
        help_text=_(
            "Dotted path of the Django model field class this facet applies to, "
            "e.g. 'django.db.models.BooleanField'. Matched by isinstance, so a "
            "more specific class takes precedence over its base."
        ),
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["field_class", "operator"],
                name="unique_operator_per_field_class",
            ),
        ]

    def __str__(self):
        return f"{self.field_class}: {self.operator}"


class AdvancedSearchOperandComponent(models.Model):
    id = models.AutoField(primary_key=True)
    datatype = models.OneToOneField(
        "models.DDataType",
        on_delete=models.CASCADE,
        db_column="datatypeid",
        verbose_name=_("Data Type"),
        help_text=_(
            "The data type whose values this component edits in the advanced "
            "search builder. Data types without one are edited inline with "
            "their node's widget."
        ),
    )
    slug = models.CharField(
        max_length=50,
        verbose_name=_("Slug"),
        help_text=_(
            "Shared by data types whose values are edited the same way, "
            "e.g. date and edtf."
        ),
    )
    label = I18n_TextField(verbose_name=_("Label"))
    icon = models.CharField(max_length=100, verbose_name=_("Icon"))
    component = models.CharField(
        max_length=255,
        verbose_name=_("Component"),
        help_text=_(
            "Path of the Vue component that edits the value in the side "
            "panel, relative to the frontend source root."
        ),
    )
    sets_operator = models.BooleanField(
        default=False,
        verbose_name=_("Sets operator"),
        help_text=_(
            "Whether the component chooses the operator itself, so the "
            "builder does not show its own operator select."
        ),
    )

    def serialize(self, fields=None, exclude=None, **kwargs):
        return {
            "datatype_id": self.datatype_id,
            "slug": self.slug,
            "label": self.label,
            "icon": self.icon,
            "component": self.component,
            "sets_operator": self.sets_operator,
        }

    def __str__(self):
        return f"{self.datatype_id}: {self.component}"


def _get_operand_normalizer(datatype_name):
    from arches_search.utils.advanced_search.operand_normalization.operand_normalizer_factory import (
        OperandNormalizerFactory,
    )

    return OperandNormalizerFactory().get_normalizer(datatype_name)


def _normalize_operands_via_factory(operand_items, datatype_name):
    normalizer = _get_operand_normalizer(datatype_name)
    return [
        {**operand_item, "value": normalizer.normalize_value(operand_item)}
        for operand_item in operand_items
    ]


class TermSearch(models.Model):
    id = models.AutoField(primary_key=True)
    tileid = models.ForeignKey(
        "models.Tile",
        on_delete=models.CASCADE,
        db_column="tileid",
        db_index=False,
    )
    resourceinstanceid = models.ForeignKey(
        "models.ResourceInstance",
        on_delete=models.CASCADE,
        db_column="resourceinstanceid",
        db_index=False,
    )
    graph_slug = models.TextField()
    node_alias = models.TextField()
    language = models.TextField()
    datatype = models.TextField()
    valuetype = models.TextField(default="")
    value = models.TextField()
    search_vector = models.GeneratedField(
        null=True,
        db_persist=True,
        expression=SearchVector(
            "value",
            config=next(
                (lang[1] for lang in settings.LANGUAGES if lang[0] == F("language")),
                get_language_info(get_language())["name"].lower(),
            ),
        ),
        output_field=SearchVectorField(),
    )

    @classmethod
    def normalize_operands(cls, operand_items, *, datatype_name):
        normalizer = _get_operand_normalizer(datatype_name)

        normalized_items = []
        resolved_filter_value = None
        for operand_item in operand_items:
            item_filter_value = normalizer.resolve_filter_value(operand_item)
            if item_filter_value is not None:
                if resolved_filter_value is None:
                    resolved_filter_value = item_filter_value
                elif item_filter_value != resolved_filter_value:
                    raise ValueError("Operands resolved to different filter values")
            normalized_items.append(
                {**operand_item, "value": normalizer.normalize_value(operand_item)}
            )

        return normalized_items, resolved_filter_value

    class Meta:
        managed = True
        db_table = "arches_search_terms"
        constraints = []
        indexes = [
            models.Index(fields=["resourceinstanceid"]),
            models.Index(fields=["tileid"]),
            models.Index(fields=["datatype"]),
            models.Index(fields=["node_alias"]),
            models.Index(fields=["language"]),
            models.Index(
                fields=["graph_slug", "node_alias", "resourceinstanceid", "tileid"]
            ),
            GinIndex(
                name="gslug_na_val",
                fields=["graph_slug", "node_alias", "value"],
                opclasses=["text_ops", "text_ops", "gin_trgm_ops"],
            ),
            GinIndex(
                name="gslug_na_lang_val",
                fields=["graph_slug", "node_alias", "language", "value"],
                opclasses=["text_ops", "text_ops", "text_ops", "gin_trgm_ops"],
            ),
            GinIndex(
                name="gslug_na_tile_val",
                fields=["graph_slug", "node_alias", "tileid", "value"],
                opclasses=["text_ops", "text_ops", "uuid_ops", "gin_trgm_ops"],
            ),
            GinIndex(
                name="gslug_na_tile_lang_val",
                fields=["graph_slug", "node_alias", "tileid", "language", "value"],
                opclasses=[
                    "text_ops",
                    "text_ops",
                    "uuid_ops",
                    "text_ops",
                    "gin_trgm_ops",
                ],
            ),
            GinIndex(fields=["search_vector"]),
            GinIndex(
                name="term_value_trgm", fields=["value"], opclasses=["gin_trgm_ops"]
            ),
        ]


class NumericSearch(models.Model):
    id = models.AutoField(primary_key=True)
    tileid = models.ForeignKey(
        "models.Tile",
        on_delete=models.CASCADE,
        db_column="tileid",
        db_index=False,
    )
    resourceinstanceid = models.ForeignKey(
        "models.ResourceInstance",
        on_delete=models.CASCADE,
        db_column="resourceinstanceid",
        db_index=False,
    )
    graph_slug = models.TextField()
    node_alias = models.TextField()
    datatype = models.TextField()
    value = models.DecimalField(decimal_places=10, max_digits=64)

    @classmethod
    def normalize_operands(cls, operand_items, *, datatype_name):
        return _normalize_operands_via_factory(operand_items, datatype_name), None

    class Meta:
        managed = True
        db_table = "arches_search_numeric"
        constraints = []
        indexes = [
            models.Index(fields=["resourceinstanceid"]),
            models.Index(fields=["tileid"]),
            models.Index(fields=["datatype"]),
            models.Index(fields=["node_alias"]),
            models.Index(fields=["value"]),
            models.Index(fields=["graph_slug", "node_alias", "value"]),
            models.Index(
                fields=["graph_slug", "node_alias", "resourceinstanceid", "tileid"]
            ),
            models.Index(fields=["graph_slug", "node_alias", "tileid", "value"]),
        ]


class UUIDSearch(models.Model):
    id = models.AutoField(primary_key=True)
    tileid = models.ForeignKey(
        "models.Tile",
        on_delete=models.CASCADE,
        db_column="tileid",
        db_index=False,
    )
    resourceinstanceid = models.ForeignKey(
        "models.ResourceInstance",
        on_delete=models.CASCADE,
        db_column="resourceinstanceid",
        db_index=False,
    )
    graph_slug = models.TextField()
    node_alias = models.TextField()
    datatype = models.TextField()
    value = models.UUIDField()

    class Meta:
        managed = True
        db_table = "arches_search_uuid"
        constraints = []
        indexes = [
            models.Index(fields=["resourceinstanceid"]),
            models.Index(fields=["tileid"]),
            models.Index(fields=["datatype"]),
            models.Index(fields=["node_alias"]),
            models.Index(fields=["value"]),
            models.Index(
                fields=["graph_slug", "node_alias", "value", "resourceinstanceid"]
            ),
            models.Index(
                fields=["graph_slug", "node_alias", "resourceinstanceid", "tileid"]
            ),
            models.Index(fields=["graph_slug", "node_alias", "tileid", "value"]),
        ]

    @classmethod
    def normalize_operands(cls, operand_items, *, datatype_name):
        return _normalize_operands_via_factory(operand_items, datatype_name), None


class DateSearch(models.Model):
    id = models.AutoField(primary_key=True)
    tileid = models.ForeignKey(
        "models.Tile",
        on_delete=models.CASCADE,
        db_column="tileid",
        db_index=False,
    )
    resourceinstanceid = models.ForeignKey(
        "models.ResourceInstance",
        on_delete=models.CASCADE,
        db_column="resourceinstanceid",
        db_index=False,
    )
    graph_slug = models.TextField()
    node_alias = models.TextField()
    datatype = models.TextField()
    value = models.BigIntegerField()

    class Meta:
        managed = True
        db_table = "arches_search_date"
        constraints = []
        indexes = [
            models.Index(fields=["resourceinstanceid"]),
            models.Index(fields=["tileid"]),
            models.Index(fields=["datatype"]),
            models.Index(fields=["node_alias"]),
            models.Index(fields=["value"]),
            models.Index(fields=["graph_slug", "node_alias", "value"]),
            models.Index(
                fields=["graph_slug", "node_alias", "resourceinstanceid", "tileid"]
            ),
            models.Index(fields=["graph_slug", "node_alias", "tileid", "value"]),
        ]

    @classmethod
    def normalize_operands(cls, operand_items, *, datatype_name):
        return _normalize_operands_via_factory(operand_items, datatype_name), None


class DateRangeSearch(models.Model):
    id = models.AutoField(primary_key=True)
    tileid = models.ForeignKey(
        "models.Tile",
        on_delete=models.CASCADE,
        db_column="tileid",
        db_index=False,
    )
    resourceinstanceid = models.ForeignKey(
        "models.ResourceInstance",
        on_delete=models.CASCADE,
        db_column="resourceinstanceid",
        db_index=False,
    )
    graph_slug = models.TextField()
    node_alias = models.TextField()
    datatype = models.TextField()
    start_value = models.BigIntegerField()
    end_value = models.BigIntegerField()

    class Meta:
        managed = True
        db_table = "arches_search_date_range"
        constraints = []
        indexes = [
            models.Index(fields=["resourceinstanceid"]),
            models.Index(fields=["tileid"]),
            models.Index(fields=["datatype"]),
            models.Index(fields=["node_alias"]),
            models.Index(
                fields=["graph_slug", "node_alias", "start_value", "end_value"]
            ),
            models.Index(
                fields=["graph_slug", "node_alias", "resourceinstanceid", "tileid"]
            ),
            models.Index(
                fields=[
                    "graph_slug",
                    "node_alias",
                    "tileid",
                    "start_value",
                    "end_value",
                ]
            ),
            models.Index(fields=["graph_slug", "node_alias", "end_value"]),
        ]

    normalize_operands = DateSearch.normalize_operands


class BooleanSearch(models.Model):
    id = models.AutoField(primary_key=True)
    tileid = models.ForeignKey(
        "models.Tile",
        on_delete=models.CASCADE,
        db_column="tileid",
        db_index=False,
    )
    resourceinstanceid = models.ForeignKey(
        "models.ResourceInstance",
        on_delete=models.CASCADE,
        db_column="resourceinstanceid",
        db_index=False,
    )
    graph_slug = models.TextField()
    node_alias = models.TextField()
    datatype = models.TextField()
    value = models.BooleanField()

    @classmethod
    def normalize_operands(cls, operand_items, *, datatype_name):
        return _normalize_operands_via_factory(operand_items, datatype_name), None

    class Meta:
        managed = True
        db_table = "arches_search_boolean"
        constraints = []
        indexes = [
            models.Index(fields=["resourceinstanceid"]),
            models.Index(fields=["tileid"]),
            models.Index(fields=["datatype"]),
            models.Index(fields=["node_alias"]),
            models.Index(fields=["value"]),
            models.Index(fields=["graph_slug", "node_alias", "value"]),
            models.Index(
                fields=["graph_slug", "node_alias", "resourceinstanceid", "tileid"]
            ),
            models.Index(fields=["graph_slug", "node_alias", "tileid", "value"]),
        ]


class GeometrySearch(models.Model):
    id = models.AutoField(primary_key=True)
    tileid = models.ForeignKey(
        "models.Tile",
        on_delete=models.CASCADE,
        db_column="tileid",
        db_index=False,
    )
    resourceinstanceid = models.ForeignKey(
        "models.ResourceInstance",
        on_delete=models.CASCADE,
        db_column="resourceinstanceid",
        db_index=False,
    )
    graph_slug = models.TextField()
    node_alias = models.TextField()
    datatype = models.TextField()
    geom = GeometryField(srid=4326, spatial_index=False)

    @classmethod
    def normalize_operands(cls, operand_items, *, datatype_name):
        return _normalize_operands_via_factory(operand_items, datatype_name), None

    class Meta:
        managed = True
        db_table = "arches_search_geometry"
        indexes = [
            models.Index(
                fields=["resourceinstanceid"],
                name="arches_sear_resourc_geo_idx",
            ),
            models.Index(fields=["tileid"], name="arches_sear_tileid_geo_idx"),
            models.Index(fields=["node_alias"], name="arches_sear_nodeal_geo_idx"),
            models.Index(
                fields=["graph_slug", "node_alias", "resourceinstanceid", "tileid"],
                name="arches_sear_subject_geo_idx",
            ),
            GistIndex(fields=["geom"], name="arches_sear_geom_gist_idx"),
        ]


class FileListSearch(models.Model):
    id = models.AutoField(primary_key=True)
    tileid = models.ForeignKey(
        "models.Tile",
        on_delete=models.CASCADE,
        db_column="tileid",
        db_index=False,
    )
    resourceinstanceid = models.ForeignKey(
        "models.ResourceInstance",
        on_delete=models.CASCADE,
        db_column="resourceinstanceid",
        db_index=False,
    )
    graph_slug = models.TextField()
    node_alias = models.TextField()
    datatype = models.TextField()
    value = models.TextField(null=True, blank=True)
    extension = models.TextField(null=True, blank=True)
    file_size = models.BigIntegerField(null=True, blank=True)
    modified_at = models.FloatField(null=True, blank=True)

    @classmethod
    def normalize_operands(cls, operand_items, *, datatype_name):
        return _normalize_operands_via_factory(operand_items, datatype_name), None

    class Meta:
        managed = True
        db_table = "arches_search_file_list"
        constraints = []
        indexes = [
            models.Index(fields=["resourceinstanceid"], name="afls_resource_idx"),
            models.Index(fields=["tileid"], name="afls_tile_idx"),
            models.Index(fields=["datatype"], name="afls_datatype_idx"),
            models.Index(fields=["node_alias"], name="afls_node_alias_idx"),
            models.Index(fields=["extension"], name="afls_extension_idx"),
            models.Index(fields=["file_size"], name="afls_file_size_idx"),
            models.Index(fields=["modified_at"], name="afls_modified_at_idx"),
            models.Index(
                fields=["graph_slug", "node_alias", "resourceinstanceid", "tileid"],
                name="afls_scope_idx",
            ),
            models.Index(
                fields=["graph_slug", "node_alias", "extension"],
                name="afls_subject_ext_idx",
            ),
            models.Index(
                fields=["graph_slug", "node_alias", "file_size"],
                name="afls_subject_size_idx",
            ),
            models.Index(
                fields=["graph_slug", "node_alias", "modified_at"],
                name="afls_subject_mod_idx",
            ),
            GinIndex(
                fields=["value"],
                name="afls_value_trgm_idx",
                opclasses=["gin_trgm_ops"],
            ),
            GinIndex(
                fields=["graph_slug", "node_alias", "value"],
                name="afls_subject_name_trgm",
                opclasses=["text_ops", "text_ops", "gin_trgm_ops"],
            ),
        ]


class SavedSearch(models.Model):
    savedsearchid = models.UUIDField(primary_key=True, default=uuid.uuid4)
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True, default="")
    query_definition = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)
    creator = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="saved_searches",
    )

    class Meta:
        managed = True
        db_table = "arches_search_saved_searches"


class SharedSearchXUser(models.Model):
    id = models.AutoField(primary_key=True)
    saved_search = models.ForeignKey(
        SavedSearch,
        on_delete=models.CASCADE,
        related_name="shared_users",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
    )

    class Meta:
        managed = True
        db_table = "arches_search_shared_searches_x_users"
        constraints = [
            models.UniqueConstraint(
                fields=["saved_search", "user"],
                name="unique_shared_search_user",
            )
        ]


class NodeFilterConfig(models.Model):
    id = models.AutoField(primary_key=True)
    config = models.JSONField(default=dict)
    slug = models.TextField(default="filtering")
    graph = models.ForeignKey(
        "models.GraphModel",
        on_delete=models.CASCADE,
        related_name="node_filter_configs",
    )

    class Meta:
        managed = True
        db_table = "arches_search_node_filter_config"
        constraints = [
            models.UniqueConstraint(
                fields=["graph", "slug"],
                name="unique_node_filter_config_slug_per_graph",
            )
        ]

    def __str__(self):
        graph_name = getattr(self.graph, "name", "Unknown")
        return f"NodeFilterConfig ({self.slug}) for {graph_name}"


class SharedSearchXGroup(models.Model):
    id = models.AutoField(primary_key=True)
    saved_search = models.ForeignKey(
        SavedSearch,
        on_delete=models.CASCADE,
        related_name="shared_groups",
    )
    group = models.ForeignKey(
        "auth.Group",
        on_delete=models.CASCADE,
    )

    class Meta:
        managed = True
        db_table = "arches_search_shared_searches_x_groups"
        constraints = [
            models.UniqueConstraint(
                fields=["saved_search", "group"],
                name="unique_shared_search_group",
            )
        ]


class SearchResultSet(models.Model):
    """The resources a map context's search matched, saved when the context
    is made so its tiles and location summary read a list instead of running
    the search again for every tile. Built as one user, it is read only for
    that user; anyone else runs the search with their own permissions."""

    context_id = models.UUIDField(primary_key=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        on_delete=models.DB_CASCADE,
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        managed = True
        db_table = "arches_search_result_sets"


class SearchResultSetMember(models.Model):
    id = models.BigAutoField(primary_key=True)
    result_set = models.ForeignKey(
        SearchResultSet,
        on_delete=models.DB_CASCADE,
        related_name="members",
        # The unique constraint below leads with this column and indexes it
        db_index=False,
    )
    resourceinstanceid = models.UUIDField()

    class Meta:
        managed = True
        db_table = "arches_search_result_set_members"
        constraints = [
            models.UniqueConstraint(
                fields=["result_set", "resourceinstanceid"],
                name="unique_result_set_member",
            )
        ]
