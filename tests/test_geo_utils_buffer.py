import math

from django.contrib.gis.geos import Point
from django.test import SimpleTestCase

from arches_search.utils.geo_utils import GeoUtils, buffer_in_meters

# python manage.py test tests.test_geo_utils_buffer --settings="tests.test_settings"

MEAN_EARTH_RADIUS_METERS = 6371008.8
# The sphere used to check distances differs from the WGS84 ellipsoid by up to
# about half a percent, and the buffer's polygon cuts inside its circle
DISTANCE_TOLERANCE = 0.01


def great_circle_meters(lon_a, lat_a, lon_b, lat_b):
    lat_a_rad, lat_b_rad = math.radians(lat_a), math.radians(lat_b)
    half_dlat = math.radians(lat_b - lat_a) / 2
    half_dlon = math.radians(lon_b - lon_a) / 2
    haversine = (
        math.sin(half_dlat) ** 2
        + math.cos(lat_a_rad) * math.cos(lat_b_rad) * math.sin(half_dlon) ** 2
    )
    return 2 * MEAN_EARTH_RADIUS_METERS * math.asin(math.sqrt(haversine))


class BufferInMetersTests(SimpleTestCase):
    def assert_ring_is_distance_from(self, buffered, centre, distance_meters):
        for lon, lat in buffered.exterior_ring.coords:
            reach = great_circle_meters(centre.x, centre.y, lon, lat)
            self.assertAlmostEqual(reach / distance_meters, 1, delta=DISTANCE_TOLERANCE)

    def test_reaches_the_distance_at_the_equator(self):
        centre = Point(10.0, 0.0, srid=4326)
        self.assert_ring_is_distance_from(buffer_in_meters(centre, 2000), centre, 2000)

    def test_reaches_the_distance_far_from_the_equator(self):
        """
        Buffered in Web Mercator, this fell short by half: at 60 degrees a
        Mercator meter is half a true meter.
        """
        centre = Point(10.0, 60.0, srid=4326)
        self.assert_ring_is_distance_from(buffer_in_meters(centre, 2000), centre, 2000)

    def test_returns_wgs84(self):
        buffered = buffer_in_meters(Point(10.0, 60.0, srid=4326), 500)
        self.assertEqual(buffered.srid, 4326)
        self.assertEqual(buffered.geom_type, "Polygon")


class MapFilterToUnionBufferTests(SimpleTestCase):
    def feature_collection(self, distance, units):
        return {
            "features": [
                {
                    "geometry": {"type": "Point", "coordinates": [11.0, 44.0]},
                    "properties": {
                        "buffer_distance": distance,
                        "buffer_units": units,
                    },
                }
            ]
        }

    def test_finds_a_point_inside_the_buffer_distance(self):
        # About 1 km north of the drawn point
        nearby = Point(11.0, 44.009, srid=4326)
        union = GeoUtils().map_filter_to_union(
            self.feature_collection(1.1, "kilometers")
        )
        self.assertTrue(union.contains(nearby))

    def test_leaves_out_a_point_beyond_the_buffer_distance(self):
        nearby = Point(11.0, 44.009, srid=4326)
        union = GeoUtils().map_filter_to_union(
            self.feature_collection(0.9, "kilometers")
        )
        self.assertFalse(union.contains(nearby))

    def test_converts_the_units(self):
        nearby = Point(11.0, 44.009, srid=4326)
        union = GeoUtils().map_filter_to_union(self.feature_collection(0.7, "miles"))
        self.assertTrue(union.contains(nearby))
