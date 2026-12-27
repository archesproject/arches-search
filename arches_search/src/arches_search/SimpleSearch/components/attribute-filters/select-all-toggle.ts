import type { ReferenceSelectNodeValue } from "@/arches_controlled_lists/datatypes/reference-select/types.ts";

// True when every option in view is already selected, so the toggle should
// offer to clear them. An empty list has nothing to select.
export function areAllShownSelected(
    shownOptions: ReferenceSelectNodeValue[],
    selected: ReferenceSelectNodeValue[],
): boolean {
    if (shownOptions.length === 0) {
        return false;
    }
    const selectedUris = new Set(selected.map((value) => value.uri));
    return shownOptions.every((option) => selectedUris.has(option.uri));
}

// Selects every option in view, or clears them when all are already selected.
// Only the options in view change: a filtered list leaves the selections it
// hides alone.
export function toggleAllShown(
    shownOptions: ReferenceSelectNodeValue[],
    selected: ReferenceSelectNodeValue[],
): ReferenceSelectNodeValue[] {
    const shownUris = new Set(shownOptions.map((option) => option.uri));
    if (areAllShownSelected(shownOptions, selected)) {
        return selected.filter((value) => !shownUris.has(value.uri));
    }
    const selectedUris = new Set(selected.map((value) => value.uri));
    return [
        ...selected,
        ...shownOptions.filter((option) => !selectedUris.has(option.uri)),
    ];
}
