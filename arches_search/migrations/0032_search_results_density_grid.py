import uuid

from django.db import migrations

LAYER_UUID = uuid.UUID("a1b2c3d4-e5f6-7890-abcd-ef1234567890")
SOURCE_NAME = "arches-search-results"
SOURCE_LAYER = "search-results"
DENSITY_LAYER_ID = "arches-search-results-density"
POLYGON_LAYER_IDS = ("arches-search-results-fill", "arches-search-results-fill-outline")
LEGACY_POLYGON_FILTER = ["==", "$type", "Polygon"]
RESOURCE_COUNT = ["coalesce", ["get", "point_count"], 1]
POLYGON_FILTER = [
    "all",
    ["match", ["geometry-type"], ["Polygon", "MultiPolygon"], True, False],
    ["<=", RESOURCE_COUNT, 1],
]
DENSITY_LAYER = {
    "id": DENSITY_LAYER_ID,
    "type": "fill",
    "source": SOURCE_NAME,
    "source-layer": SOURCE_LAYER,
    "filter": [">", RESOURCE_COUNT, 1],
    # Shaded by color, as the map's overlay opacity control only scales a number.
    "paint": {
        "fill-color": [
            "interpolate",
            ["linear"],
            ["ln", RESOURCE_COUNT],
            0.69,
            "#d3dbfd",
            9.21,
            "#1f3aa8",
        ],
        "fill-opacity": 0.6,
    },
}


def update_layers(density):
    def update(apps, schema_editor):
        MapLayer = apps.get_model("models", "MapLayer")
        layer = MapLayer.objects.filter(maplayerid=LAYER_UUID).first()
        if layer is None:
            return
        definitions = [
            definition
            for definition in layer.layerdefinitions
            if definition.get("id") != DENSITY_LAYER_ID
        ]
        for definition in definitions:
            if definition.get("id") in POLYGON_LAYER_IDS:
                definition["filter"] = (
                    POLYGON_FILTER if density else LEGACY_POLYGON_FILTER
                )
        layer.layerdefinitions = (
            [DENSITY_LAYER, *definitions] if density else definitions
        )
        layer.save(update_fields=["layerdefinitions"])

    return update


class Migration(migrations.Migration):

    dependencies = [
        ("arches_search", "0031_term_suggestion_values"),
    ]

    operations = [
        migrations.RunPython(update_layers(density=True), update_layers(density=False)),
    ]
