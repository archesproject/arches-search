// What Arches sends in place of a description its template had nothing for
const MISSING_DESCRIPTION = "undefined";

// Markup or an entity, either of which means the text has to be parsed
const HTML_PATTERN = /[<&]/;
// The ends of blocks and line breaks, after which words would otherwise run
// together once the tags are gone
const BLOCK_END_PATTERN =
    /<\/(p|div|li|ul|ol|h[1-6]|blockquote|pre|tr|td|th)>|<br\s*\/?>/gi;
// Elements whose content is code, not words
const NON_TEXT_ELEMENTS = "script, style, noscript, template";
// Includes the non-breaking spaces rich text editors fill descriptions with
const WHITESPACE_PATTERN = /\s+/g;

// A resource's description as plain text, or "" when there is none: no
// description at all, a blank one, or Arches' "undefined" stand-in. A
// description from a rich text field is HTML, which is reduced to its text.
export function cleanDescription(
    description: string | null | undefined,
): string {
    const text = toPlainText(description ?? "")
        .replace(WHITESPACE_PATTERN, " ")
        .trim();
    return text.toLowerCase() === MISSING_DESCRIPTION ? "" : text;
}

// DOMParser builds an inert document: nothing in it runs or loads, so only
// its text is taken from it
function toPlainText(description: string): string {
    if (!HTML_PATTERN.test(description)) {
        return description;
    }
    const spaced = description.replace(BLOCK_END_PATTERN, "$& ");
    const parsed = new DOMParser().parseFromString(spaced, "text/html");
    parsed.body
        .querySelectorAll(NON_TEXT_ELEMENTS)
        .forEach((element) => element.remove());
    return parsed.body.textContent ?? "";
}
