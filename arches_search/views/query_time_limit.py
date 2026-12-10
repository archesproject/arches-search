import functools

from django.conf import settings
from django.db import OperationalError, connection, transaction
from django.utils.translation import gettext as _
from psycopg.errors import QueryCanceled

from arches.app.utils.response import JSONResponse

DEFAULT_SEARCH_QUERY_TIMEOUT = 30


def query_time_limit(view_method):
    @functools.wraps(view_method)
    def time_limited_view_method(view, request, *args, **kwargs):
        timeout = getattr(
            settings, "SEARCH_QUERY_TIMEOUT", DEFAULT_SEARCH_QUERY_TIMEOUT
        )
        if not timeout:
            return view_method(view, request, *args, **kwargs)
        try:
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute(
                        "SELECT set_config('statement_timeout', %s, true)",
                        [f"{timeout}s"],
                    )
                return view_method(view, request, *args, **kwargs)
        except OperationalError as error:
            if not isinstance(error.__cause__, QueryCanceled):
                raise
            return JSONResponse(
                {"error": _("This search took too long. Narrow it and try again.")},
                status=503,
            )

    return time_limited_view_method
