import django.contrib.postgres.indexes
import django.contrib.postgres.search
from django.db import migrations, models

TEXT_SEARCH_CONFIG = "arches_search_words"


class Migration(migrations.Migration):

    dependencies = [
        ("arches_search", "0029_search_indexes_and_statistics"),
    ]

    operations = [
        migrations.RunSQL(
            [
                "CREATE EXTENSION IF NOT EXISTS unaccent",
                f"CREATE TEXT SEARCH CONFIGURATION {TEXT_SEARCH_CONFIG} (COPY = simple)",
                f"ALTER TEXT SEARCH CONFIGURATION {TEXT_SEARCH_CONFIG} "
                "ALTER MAPPING FOR hword, hword_part, word WITH unaccent, simple",
            ],
            reverse_sql=f"DROP TEXT SEARCH CONFIGURATION {TEXT_SEARCH_CONFIG}",
        ),
        migrations.RemoveIndex(
            model_name="termsearch",
            name="arches_sear_search__40996d_gin",
        ),
        migrations.RemoveField(
            model_name="termsearch",
            name="search_vector",
        ),
        migrations.AddField(
            model_name="termsearch",
            name="search_vector",
            field=models.GeneratedField(
                db_persist=True,
                expression=django.contrib.postgres.search.SearchVector(
                    "value", config=TEXT_SEARCH_CONFIG
                ),
                null=True,
                output_field=django.contrib.postgres.search.SearchVectorField(),
            ),
        ),
        migrations.AddIndex(
            model_name="termsearch",
            index=django.contrib.postgres.indexes.GinIndex(
                fields=["search_vector"], name="arches_sear_search__40996d_gin"
            ),
        ),
    ]
