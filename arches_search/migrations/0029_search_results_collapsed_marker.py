import copy
import uuid

from django.db import migrations

LAYER_UUID = uuid.UUID("a1b2c3d4-e5f6-7890-abcd-ef1234567890")
CIRCLE_LAYER_ID = "arches-search-results-circle"
COLOR = "#4f6ef7"
WHITE = "#ffffff"

# Search result tiles send lines and polygons too small to see at the tile's
# zoom as points with collapsed = true. Draw those as rings so they read as
# "a shape is here" instead of a point geometry.
IS_COLLAPSED = ["==", ["get", "collapsed"], True]

ORIGINAL_PAINT = {
    "circle-color": COLOR,
    "circle-radius": 5,
    "circle-stroke-color": WHITE,
    "circle-stroke-width": 1,
}

COLLAPSED_MARKER_PAINT = {
    "circle-color": ["case", IS_COLLAPSED, WHITE, COLOR],
    "circle-radius": 5,
    "circle-stroke-color": ["case", IS_COLLAPSED, COLOR, WHITE],
    "circle-stroke-width": ["case", IS_COLLAPSED, 2.5, 1],
}


def _replace_circle_paint(apps, from_paint, to_paint):
    MapLayer = apps.get_model("models", "MapLayer")
    layer = MapLayer.objects.filter(maplayerid=LAYER_UUID).first()
    if layer is None:
        return

    layer_definitions = copy.deepcopy(layer.layerdefinitions)
    for layer_definition in layer_definitions:
        # Leave a circle layer that a project has restyled alone.
        if (
            layer_definition.get("id") == CIRCLE_LAYER_ID
            and layer_definition.get("paint") == from_paint
        ):
            layer_definition["paint"] = copy.deepcopy(to_paint)
            layer.layerdefinitions = layer_definitions
            layer.save(update_fields=["layerdefinitions"])
            return


def add_collapsed_marker_style(apps, schema_editor):
    _replace_circle_paint(apps, ORIGINAL_PAINT, COLLAPSED_MARKER_PAINT)


def remove_collapsed_marker_style(apps, schema_editor):
    _replace_circle_paint(apps, COLLAPSED_MARKER_PAINT, ORIGINAL_PAINT)


class Migration(migrations.Migration):

    dependencies = [
        ("arches_search", "0028_vocabulary_hierarchy_facets"),
    ]

    operations = [
        migrations.RunPython(add_collapsed_marker_style, remove_collapsed_marker_style),
    ]
