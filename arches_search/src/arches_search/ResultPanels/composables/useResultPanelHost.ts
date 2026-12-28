import { computed, nextTick, provide, readonly, shallowRef } from "vue";

import { RESULT_PANELS_KEY } from "@/arches_search/ResultPanels/result-panels.ts";

import type { ComputedRef } from "vue";
import type {
    OpenResultPanel,
    ResultPanels,
    ResultPanelTarget,
} from "@/arches_search/ResultPanels/result-panels.ts";
import type { ResultPanelDefinition } from "@/arches_search/ResultPanels/types.ts";

export interface ResultPanelHostHooks {
    onOpen?: (definition: ResultPanelDefinition) => void;
    onClose?: () => void;
}

export interface ResultPanelHost extends ResultPanels {
    activeDefinition: ComputedRef<ResultPanelDefinition | null>;
    // Closes from inside the panel (its Close button, Escape) and puts focus
    // back where it was when the panel opened, such as the card's button.
    dismiss: () => void;
}

// Provides ResultPanels to everything inside the calling component, which
// renders the open panel with ResultPanelOverlay.
export function provideResultPanelHost(
    definitions: ResultPanelDefinition[],
    { onOpen, onClose }: ResultPanelHostHooks = {},
): ResultPanelHost {
    const definitionsById = new Map(
        definitions.map((definition) => [definition.id, definition]),
    );
    const openPanel = shallowRef<OpenResultPanel | null>(null);
    let focusBeforeOpen: HTMLElement | null = null;

    const activeDefinition = computed<ResultPanelDefinition | null>(() =>
        openPanel.value === null
            ? null
            : definitionsById.get(openPanel.value.panelId) ?? null,
    );

    function hasPanel(panelId: string): boolean {
        return definitionsById.has(panelId);
    }

    function open(
        panelId: string,
        target: ResultPanelTarget | null = null,
    ): void {
        const definition = definitionsById.get(panelId);
        if (!definition) {
            return;
        }
        if (openPanel.value === null) {
            focusBeforeOpen =
                document.activeElement instanceof HTMLElement
                    ? document.activeElement
                    : null;
        }
        openPanel.value = { panelId, target };
        onOpen?.(definition);
    }

    function close(): void {
        if (openPanel.value === null) {
            return;
        }
        openPanel.value = null;
        onClose?.();
    }

    function dismiss(): void {
        const elementToFocus = focusBeforeOpen;
        focusBeforeOpen = null;
        close();
        void nextTick(() => {
            if (elementToFocus?.isConnected) {
                elementToFocus.focus({ preventScroll: true });
            }
        });
    }

    const host: ResultPanelHost = {
        openPanel: readonly(openPanel),
        hasPanel,
        open,
        close,
        activeDefinition,
        dismiss,
    };
    provide(RESULT_PANELS_KEY, host);
    return host;
}
