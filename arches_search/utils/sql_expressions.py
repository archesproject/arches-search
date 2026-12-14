from django.db.models import BooleanField, Expression, F, Func
from django.db.models.functions import Collate, Left

MAX_INLINED_IDS = 10_000


def ids_to_inline(id_queryset):
    ids = list(id_queryset[: MAX_INLINED_IDS + 1])
    return None if len(ids) > MAX_INLINED_IDS else ids


def value_prefix(value):
    return Collate(Left(value, 200), "und-x-icu")


class ValueInArray(Func):
    output_field = BooleanField()

    def __init__(self, column, values, array_type):
        super().__init__(F(column))
        self.values = list(values)
        self.array_type = array_type

    def as_sql(self, compiler, connection, **extra_context):
        column_sql, column_params = compiler.compile(self.source_expressions[0])
        array_literal = "{" + ",".join(str(value) for value in self.values) + "}"
        return f"{column_sql} = ANY(%s::{self.array_type}[])", [
            *column_params,
            array_literal,
        ]


# EXISTS, not IN: under an OR, IN can only hash, which is quadratic past work_mem.
class ValueInUnion(Expression):
    output_field = BooleanField()

    def __init__(self, column, querysets):
        super().__init__()
        self.column = F(column)
        self.querysets = list(querysets)

    def __eq__(self, other):
        return self is other

    def __hash__(self):
        return id(self)

    def get_source_expressions(self):
        return [self.column]

    def set_source_expressions(self, expressions):
        (self.column,) = expressions

    def as_sql(self, compiler, connection, **extra_context):
        column_sql, column_params = compiler.compile(self.column)
        # UNION, not UNION ALL: the planner sizes a UNION ALL at a fixed 200 rows.
        union = self.querysets[0].union(*self.querysets[1:])
        union_sql, union_params = union.query.get_compiler(
            connection=connection
        ).as_sql()
        return (
            f'EXISTS (SELECT 1 FROM ({union_sql}) AS "candidates"("value") '
            f'WHERE "candidates"."value" = {column_sql})',
            [*union_params, *column_params],
        )
