"""
Term matching.

Terms are matched against every indexed text value on a resource -- no node is
named. A term only matches a resource through that resource's own values; to
reach resources through their relationships, use an advanced search clause
with a `relationship`.

    matching.py                what a term matches
    suggestions.py             term lookup behind the typeahead endpoint
"""
