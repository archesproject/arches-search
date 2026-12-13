import { reactive } from "vue";

// How many items each controlled list offers, recorded by the reference filter
// once it loads a list, so a filter's chip can tell when every item is chosen.
// Shared across the page: one list's size is the same wherever it is shown.
const listSizes = reactive(new Map<string, number>());

export function recordControlledListSize(listId: string, size: number): void {
    listSizes.set(listId, size);
}

// The list's size, or undefined when no filter has loaded it yet.
export function controlledListSize(listId: string): number | undefined {
    return listSizes.get(listId);
}
