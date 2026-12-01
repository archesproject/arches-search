import django.contrib.postgres.indexes
import django.db.models.functions.text
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("arches_search", "0026_advancedsearchoperandcomponent"),
    ]

    operations = [
        migrations.RemoveIndex(
            model_name="termsearch",
            name="gslug_na_val",
        ),
        migrations.RemoveIndex(
            model_name="termsearch",
            name="gslug_na_lang_val",
        ),
        migrations.RemoveIndex(
            model_name="termsearch",
            name="gslug_na_tile_val",
        ),
        migrations.RemoveIndex(
            model_name="termsearch",
            name="gslug_na_tile_lang_val",
        ),
        migrations.AddIndex(
            model_name="termsearch",
            index=django.contrib.postgres.indexes.GinIndex(
                models.F("graph_slug"),
                models.F("node_alias"),
                django.contrib.postgres.indexes.OpClass(
                    django.db.models.functions.text.Upper("value"), name="gin_trgm_ops"
                ),
                name="gslug_na_val",
            ),
        ),
        migrations.AddIndex(
            model_name="termsearch",
            index=django.contrib.postgres.indexes.GinIndex(
                models.F("graph_slug"),
                models.F("node_alias"),
                models.F("language"),
                django.contrib.postgres.indexes.OpClass(
                    django.db.models.functions.text.Upper("value"), name="gin_trgm_ops"
                ),
                name="gslug_na_lang_val",
            ),
        ),
        migrations.AddIndex(
            model_name="termsearch",
            index=django.contrib.postgres.indexes.GinIndex(
                models.F("graph_slug"),
                models.F("node_alias"),
                models.F("tileid"),
                django.contrib.postgres.indexes.OpClass(
                    django.db.models.functions.text.Upper("value"), name="gin_trgm_ops"
                ),
                name="gslug_na_tile_val",
            ),
        ),
        migrations.AddIndex(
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
    ]
