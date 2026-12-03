import json

from django.contrib.gis.geos import GEOSGeometry

from arches.extensions.vue_components.utils.geo_utils import (
    BUFFER_UNIT_FACTORS,
    WGS84_SRID,
    GeoUtils as VueComponentsGeoUtils,
)


class GeoUtils(VueComponentsGeoUtils):
    def map_filter_to_union(self, feature_collection):
        """
        Convert a map filter FeatureCollection to a single union GEOSGeometry.
        Features with buffer_distance + buffer_units properties are expanded before unioning.
        Returns None if the collection has no valid geometries.
        """
        union_geom = None
        for feature in feature_collection.get("features", []):
            if not feature.get("geometry"):
                continue
            geom = GEOSGeometry(json.dumps(feature["geometry"]), srid=WGS84_SRID)

            props = feature.get("properties") or {}
            buffer_distance = props.get("buffer_distance")
            buffer_units = props.get("buffer_units")

            if buffer_distance and buffer_units and buffer_units in BUFFER_UNIT_FACTORS:
                distance_meters = buffer_distance * BUFFER_UNIT_FACTORS[buffer_units]
                geom = self.buffer_geometry(geom, distance_meters)
            else:
                geom = self.normalize_to_world(geom)

            union_geom = geom if union_geom is None else union_geom.union(geom)

        return union_geom
