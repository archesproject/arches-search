// Dialogs, popovers and drawers close on Escape themselves, and sit on top
const OVERLAY_SELECTOR =
    '.p-dialog, .p-popover, .p-drawer, [role="dialog"][aria-modal="true"]';

/**
 * Whether an Escape pressed anywhere on the page is left for the side panel
 * to close on. Something that used it first, such as a dropdown closing, the
 * relationship graph closing a node's popup, or a map closing its popup or
 * tool panel or cancelling a drawing, marks it handled; and an open dialog,
 * popover or drawer closes first.
 */
export function isUnclaimedEscape(event: KeyboardEvent): boolean {
    if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) {
        return false;
    }
    return document.querySelector(OVERLAY_SELECTOR) === null;
}
