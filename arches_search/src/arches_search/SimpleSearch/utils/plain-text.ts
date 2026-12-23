const MARKUP_PATTERN = /[<&]/;
const LINE_BREAKING_ELEMENT_SELECTOR =
    "address, blockquote, br, div, h1, h2, h3, h4, h5, h6, li, p, pre, td, th, tr";
const WHITESPACE_PATTERN = /\s+/g;

// Term values are indexed as stored, so a rich-text node's value arrives as
// HTML ("<p>DRW&nbsp;note</p>"). This is for display only: the search matches
// the stored value, so the original text is what must be sent.
export function toPlainText(text: string): string {
    if (!MARKUP_PATTERN.test(text)) {
        return text;
    }

    const parsedDocument = new DOMParser().parseFromString(text, "text/html");
    for (const lineBreakingElement of parsedDocument.body.querySelectorAll(
        LINE_BREAKING_ELEMENT_SELECTOR,
    )) {
        lineBreakingElement.after(" ");
    }
    return (parsedDocument.body.textContent ?? "")
        .replace(WHITESPACE_PATTERN, " ")
        .trim();
}
