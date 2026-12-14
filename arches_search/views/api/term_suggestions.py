from django.http import JsonResponse
from django.views import View

from arches_search.utils.term_search.suggestions import (
    build_term_suggestions,
)
from arches_search.views.query_time_limit import query_time_limit


class TermSuggestionView(View):
    @query_time_limit
    def get(self, request):
        query = request.GET.get("q", "").strip()
        if not query:
            return JsonResponse({"results": []})

        return JsonResponse({"results": build_term_suggestions(query, request)})
