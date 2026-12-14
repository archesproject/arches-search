from django.db import connection

VALUES_FROM_TERMS = """
    INSERT INTO arches_search_term_values (value, datatype)
    SELECT DISTINCT value, datatype FROM arches_search_terms {where}
    ON CONFLICT DO NOTHING
"""


def refresh_term_values(resource_ids=None):
    """
    Adds the values of the given resources' term rows, or rebuilds the table
    from every row when None, dropping values no row holds any more.
    """
    with connection.cursor() as cursor:
        if resource_ids is None:
            cursor.execute("TRUNCATE arches_search_term_values")
            cursor.execute(VALUES_FROM_TERMS.format(where=""))
            return
        cursor.execute(
            VALUES_FROM_TERMS.format(
                where="WHERE resourceinstanceid = ANY(%s::uuid[])"
            ),
            [[str(resource_id) for resource_id in resource_ids]],
        )


def add_tile_term_values(tile_id):
    """Adds the values of one tile's term rows, as a tile save needs."""
    with connection.cursor() as cursor:
        cursor.execute(
            VALUES_FROM_TERMS.format(where="WHERE tileid = %s"), [str(tile_id)]
        )
