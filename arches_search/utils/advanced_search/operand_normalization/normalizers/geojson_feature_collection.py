import json

from django.contrib.gis.geos import GEOSGeometry
from django.core.exceptions import ValidationError
from django.utils.translation import gettext as _

from arches.app.datatypes.datatypes import DataTypeFactory
from arches.extensions.vue_components.utils.geo_utils import (
    BUFFER_UNIT_FACTORS,
    WGS84_SRID,
    GeoUtils,
)

from arches_search.utils.advanced_search.operand_normalization.base import (
    BaseOperandNormalizer,
)


class GeojsonFeatureCollectionOperandNormalizer(BaseOperandNormalizer):
    def __init__(self):
        super().__init__()
        self.datatype = DataTypeFactory().get_instance("geojson-feature-collection")

    def normalize_value(self, operand_item):
        value = operand_item.get("value")

        if isinstance(value, dict) and value.get("type") == "FeatureCollection":
            return self._union_feature_collection(value)

        if isinstance(value, dict):
            value = json.dumps(value)

        # GEOSGeometry raises GEOSException/ValueError, which would surface as
        # a 500 where a bad FeatureCollection gives a 400.
        try:
            return GeoUtils().normalize_to_world(GEOSGeometry(value, srid=WGS84_SRID))
        except ValidationError:
            raise
        except Exception as error:
            raise ValidationError(
                _("Could not read the geometry operand: %(reason)s.")
                % {"reason": error}
            )

    @staticmethod
    def _union_feature_collection(feature_collection):
        """
        A FeatureCollection is not a geometry, so it is reduced to one.

        Each feature may carry its own buffer_distance/buffer_units, which have
        to be applied before the features are unioned -- the same conversion a
        map filter has always used.
        """
        geo_utils = GeoUtils()
        union_geometry = None
        for feature in feature_collection.get("features", []):
            if not feature.get("geometry"):
                continue
            geometry = GEOSGeometry(json.dumps(feature["geometry"]), srid=WGS84_SRID)

            properties = feature.get("properties") or {}
            buffer_distance = properties.get("buffer_distance")
            buffer_units = properties.get("buffer_units")
            if buffer_distance and buffer_units and buffer_units in BUFFER_UNIT_FACTORS:
                geometry = geo_utils.buffer_geometry(
                    geometry, buffer_distance * BUFFER_UNIT_FACTORS[buffer_units]
                )
            else:
                geometry = geo_utils.normalize_to_world(geometry)

            if union_geometry is None:
                union_geometry = geometry
            else:
                union_geometry = union_geometry.union(geometry)

        if union_geometry is None:
            raise ValidationError(
                _("A geometry operand must carry at least one geometry.")
            )
        return union_geometry
