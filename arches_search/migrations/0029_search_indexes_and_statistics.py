import django.contrib.postgres.indexes
import django.db.models.functions.text
from django.contrib.postgres.operations import (
    AddIndexConcurrently,
    RemoveIndexConcurrently,
)
from django.db import migrations, models

SEARCH_TABLES = [
    "arches_search_terms",
    "arches_search_uuid",
    "arches_search_numeric",
    "arches_search_date",
    "arches_search_date_range",
    "arches_search_boolean",
    "arches_search_geometry",
    "arches_search_file_list",
]
UNUSED_INDEXES = [
    ("termsearch", "arches_sear_datatyp_9d826b_idx"),
    ("termsearch", "arches_sear_node_al_e52887_idx"),
    ("termsearch", "arches_sear_languag_ecd225_idx"),
    ("termsearch", "gslug_na_val"),
    ("termsearch", "gslug_na_lang_val"),
    ("termsearch", "gslug_na_tile_val"),
    ("uuidsearch", "arches_sear_datatyp_6f5917_idx"),
    ("uuidsearch", "arches_sear_node_al_cdede4_idx"),
]


class Migration(migrations.Migration):
    atomic = False

    dependencies = [
        ("arches_search", "0028_vocabulary_hierarchy_facets"),
    ]

    operations = [
        *[
            RemoveIndexConcurrently(model_name=model_name, name=name)
            for model_name, name in UNUSED_INDEXES
        ],
        RemoveIndexConcurrently(
            model_name="termsearch",
            name="gslug_na_tile_lang_val",
        ),
        AddIndexConcurrently(
            model_name="termsearch",
            index=django.contrib.postgres.indexes.GinIndex(
                models.F("graph_slug"),
                models.F("node_alias"),
                models.F("tileid"),
                models.F("language"),
                django.contrib.postgres.indexes.OpClass(
                    django.db.models.functions.text.Upper("value"), name="gin_trgm_ops"
                ),
                name="gslug_na_tile_lang_val",
            ),
        ),
        migrations.RunSQL(
            [
                f"ALTER TABLE {table} ALTER COLUMN resourceinstanceid SET STATISTICS 1000"
                for table in SEARCH_TABLES
            ],
            reverse_sql=[
                f"ALTER TABLE {table} ALTER COLUMN resourceinstanceid SET STATISTICS -1"
                for table in SEARCH_TABLES
            ],
        ),
        # One value can be held by millions of rows; a default sample misses it.
        migrations.RunSQL(
            [
                "ALTER TABLE arches_search_terms ALTER COLUMN value SET STATISTICS 1000",
                "ALTER TABLE arches_search_uuid ALTER COLUMN value SET STATISTICS 1000",
            ],
            reverse_sql=[
                "ALTER TABLE arches_search_terms ALTER COLUMN value SET STATISTICS -1",
                "ALTER TABLE arches_search_uuid ALTER COLUMN value SET STATISTICS -1",
            ],
        ),
        # Values are used by few nodes, and a node's values share a language, so
        # node, language and value can't be estimated apart.
        migrations.RunSQL(
            [
                "CREATE STATISTICS IF NOT EXISTS term_node_value_upper (mcv) "
                "ON graph_slug, node_alias, language, (upper(value)) "
                "FROM arches_search_terms",
                "ALTER STATISTICS term_node_value_upper SET STATISTICS 1000",
                "CREATE STATISTICS IF NOT EXISTS uuid_node_value (mcv) "
                "ON graph_slug, node_alias, value FROM arches_search_uuid",
                "ALTER STATISTICS uuid_node_value SET STATISTICS 1000",
            ],
            reverse_sql=[
                "DROP STATISTICS IF EXISTS term_node_value_upper",
                "DROP STATISTICS IF EXISTS uuid_node_value",
            ],
        ),
        migrations.RunSQL(
            [f"ANALYZE {table}" for table in SEARCH_TABLES],
            reverse_sql=migrations.RunSQL.noop,
        ),
    ]
