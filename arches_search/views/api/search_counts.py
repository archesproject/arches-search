from django.core.exceptions import ValidationError

from arches.app.utils.betterJSONSerializer import JSONDeserializer
from arches.app.utils.response import JSONResponse
from arches.app.views.api import APIBase

from arches_search.utils.search import (
    SearchCompiler,
    SearchPayload,
    validate_search_payload,
)
from arches_search.views.query_time_limit import query_time_limit


class SearchCountsAPI(APIBase):
    """How many resources a search matches, and how many in each graph."""

    @query_time_limit
    def post(self, request):
        body = JSONDeserializer().deserialize(request.body)

        try:
            search_payload = SearchPayload.from_body(body)
            validate_search_payload(search_payload)
            search_result = SearchCompiler(search_payload, request.user).compile()
        except ValidationError as error:
            return JSONResponse({"error": str(error)}, status=400)

        return JSONResponse(
            {
                "total_results": search_result.scoped_count,
                "resource_type_counts": search_result.resource_type_counts,
            }
        )
