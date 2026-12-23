// A year, year-month or full date, optionally negative (BCE) and optionally
// marked uncertain or approximate in EDTF style ("1940?", "1940-08~").
const SIMPLE_DATE_PATTERN = /^(-?\d{4,})(?:-(\d{2})(?:-(\d{2}))?)?[?~%]?$/;

interface DateParts {
    year: number;
    month: number | null;
    day: number | null;
}

function parseSimpleDate(value: string): DateParts | null {
    const match = SIMPLE_DATE_PATTERN.exec(value.trim());
    if (!match) {
        return null;
    }
    return {
        year: Number(match[1]),
        month: match[2] ? Number(match[2]) : null,
        day: match[3] ? Number(match[3]) : null,
    };
}

// Comparable number for the first or last day a value covers: "1945" starts
// on 1945-01-01 and ends on 1945-12-31.
function boundary(parts: DateParts, edge: "start" | "end"): number {
    const month = parts.month ?? (edge === "start" ? 1 : 12);
    const day = parts.day ?? (edge === "start" ? 1 : 31);
    return parts.year * 10000 + month * 100 + day;
}

// True when a range's "from" value begins after its "to" value ends, so the
// range is backwards. Values it cannot read (EDTF such as "194X" or
// "1940/1945", or nothing entered yet) are never reported as backwards.
export function isDateRangeReversed(
    fromValue: string,
    toValue: string,
): boolean {
    const from = parseSimpleDate(fromValue);
    const to = parseSimpleDate(toValue);
    if (!from || !to) {
        return false;
    }
    return boundary(from, "start") > boundary(to, "end");
}
