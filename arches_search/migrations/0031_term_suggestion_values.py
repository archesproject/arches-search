import django.contrib.postgres.indexes
import django.contrib.postgres.search
import django.db.models.functions.comparison
import django.db.models.functions.text
from django.contrib.postgres.operations import AddIndexConcurrently
from django.db import migrations, models

VALUES_FROM_TERMS = """
    INSERT INTO arches_search_term_values (value, datatype)
    SELECT DISTINCT value, datatype FROM arches_search_terms
"""


def value_prefix():
    return django.db.models.functions.comparison.Collate(
        django.db.models.functions.text.Left("value", 200), "und-x-icu"
    )


class Migration(migrations.Migration):
    atomic = False

    dependencies = [
        ("arches_search", "0030_language_neutral_text_search"),
    ]

    operations = [
        AddIndexConcurrently(
            model_name="termsearch",
            index=models.Index(value_prefix(), name="term_value_prefix"),
        ),
        migrations.CreateModel(
            name="TermValue",
            fields=[
                ("id", models.AutoField(primary_key=True, serialize=False)),
                ("value", models.TextField()),
                ("datatype", models.TextField()),
                (
                    "search_vector",
                    models.GeneratedField(
                        db_persist=True,
                        expression=django.contrib.postgres.search.SearchVector(
                            "value", config="arches_search_words"
                        ),
                        output_field=django.contrib.postgres.search.SearchVectorField(),
                    ),
                ),
            ],
            options={
                "db_table": "arches_search_term_values",
                "managed": True,
            },
        ),
        migrations.RunSQL(
            "ALTER TABLE arches_search_term_values ALTER COLUMN value SET STATISTICS 1000",
            reverse_sql=migrations.RunSQL.noop,
        ),
        migrations.RunSQL(VALUES_FROM_TERMS, reverse_sql=migrations.RunSQL.noop),
        migrations.AddConstraint(
            model_name="termvalue",
            constraint=models.UniqueConstraint(
                django.db.models.functions.text.MD5("value"),
                models.F("datatype"),
                name="term_value_unique",
            ),
        ),
        migrations.AddIndex(
            model_name="termvalue",
            index=models.Index(value_prefix(), name="term_value_order"),
        ),
        migrations.AddIndex(
            model_name="termvalue",
            index=django.contrib.postgres.indexes.GinIndex(
                django.contrib.postgres.indexes.OpClass("value", name="gin_trgm_ops"),
                name="term_value_trigram",
            ),
        ),
        migrations.AddIndex(
            model_name="termvalue",
            index=django.contrib.postgres.indexes.GinIndex(
                fields=["search_vector"], name="term_value_vector"
            ),
        ),
        migrations.RunSQL(
            [
                "ANALYZE arches_search_terms",
                "ANALYZE arches_search_term_values",
            ],
            reverse_sql=migrations.RunSQL.noop,
        ),
    ]
