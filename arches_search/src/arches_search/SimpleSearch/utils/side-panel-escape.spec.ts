import { describe, expect, it } from "vitest";

import { isUnclaimedEscape } from "@/arches_search/SimpleSearch/utils/side-panel-escape.ts";

function pressOn(target: Element, init: KeyboardEventInit): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...init,
    });
    let seen: KeyboardEvent | null = null;
    document.addEventListener("keydown", (received) => (seen = received), {
        once: true,
    });
    target.dispatchEvent(event);
    return seen ?? event;
}

describe("isUnclaimedEscape", () => {
    it("leaves a plain Escape for the panel", () => {
        const button = document.createElement("button");
        document.body.append(button);

        expect(isUnclaimedEscape(pressOn(button, { key: "Escape" }))).toBe(
            true,
        );
        button.remove();
    });

    it("ignores other keys", () => {
        const button = document.createElement("button");
        document.body.append(button);

        expect(isUnclaimedEscape(pressOn(button, { key: "Enter" }))).toBe(
            false,
        );
        button.remove();
    });

    it("ignores an Escape something inside already handled", () => {
        const input = document.createElement("input");
        input.addEventListener("keydown", (event) => event.preventDefault());
        document.body.append(input);

        expect(isUnclaimedEscape(pressOn(input, { key: "Escape" }))).toBe(
            false,
        );
        input.remove();
    });

    it("leaves an Escape the map did not use for the panel", () => {
        const map = document.createElement("div");
        map.className = "map-component";
        const canvas = document.createElement("canvas");
        map.append(canvas);
        document.body.append(map);

        expect(isUnclaimedEscape(pressOn(canvas, { key: "Escape" }))).toBe(
            true,
        );
        map.remove();
    });

    it("ignores an Escape the map used", () => {
        const map = document.createElement("div");
        map.className = "map-component";
        map.addEventListener("keydown", (event) => event.preventDefault());
        const canvas = document.createElement("canvas");
        map.append(canvas);
        document.body.append(map);

        expect(isUnclaimedEscape(pressOn(canvas, { key: "Escape" }))).toBe(
            false,
        );
        map.remove();
    });
});
