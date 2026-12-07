import { onMounted, ref } from "vue";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import ClauseOperandBuilder from "@/arches_search/AdvancedSearch/components/QueryBuilder/components/ClauseBuilder/components/ClauseOperandBuilder.vue";

import type { GraphModel, Node } from "@/arches_search/AdvancedSearch/types.ts";

const subjectTerminalNode = { alias: "related_resource" } as Node;
const subjectTerminalGraph = { slug: "test_graph" } as GraphModel;

const GenericWidgetStub = {
    name: "GenericWidget",
    props: [
        "mode",
        "graphSlug",
        "nodeAlias",
        "shouldShowLabel",
        "value",
        "aliasedNodeData",
    ],
    template: "<div />",
};

describe("ClauseOperandBuilder hydration", () => {
    it("rebuilds aliased-node-data from a loaded resource-instance operand", () => {
        const wrapper = mount(ClauseOperandBuilder, {
            props: {
                subjectTerminalNode,
                subjectTerminalGraph,
                modelValue: {
                    type: "LITERAL",
                    value: [
                        { resourceId: "9c9c9c9c-0000-0000-0000-000000000000" },
                    ],
                    display_value: "Amber Specimen",
                },
            },
            global: {
                stubs: { GenericWidget: GenericWidgetStub },
            },
        });

        const widget = wrapper.findComponent(GenericWidgetStub);
        expect(widget.props("aliasedNodeData")).toEqual({
            node_value: [
                { resourceId: "9c9c9c9c-0000-0000-0000-000000000000" },
            ],
            display_value: "Amber Specimen",
            details: [],
        });
    });

    it("has no hydration data for a fresh clause with no stored value", () => {
        const wrapper = mount(ClauseOperandBuilder, {
            props: {
                subjectTerminalNode,
                subjectTerminalGraph,
                modelValue: null,
            },
            global: {
                stubs: { GenericWidget: GenericWidgetStub },
            },
        });

        const widget = wrapper.findComponent(GenericWidgetStub);
        expect(widget.props("aliasedNodeData")).toBeUndefined();
    });

    it("hands the widget's own edits back to it, keeping every language", async () => {
        const wrapper = mount(ClauseOperandBuilder, {
            props: {
                subjectTerminalNode,
                subjectTerminalGraph,
                modelValue: null,
            },
            global: {
                stubs: { GenericWidget: GenericWidgetStub },
            },
        });
        const editedAliasedNodeData = {
            node_value: {
                en: { value: "Barcelona", direction: "ltr" },
                fr: { value: "Barcelone", direction: "ltr" },
            },
            display_value: "Barcelone",
            details: [],
        };

        const widget = wrapper.findComponent(GenericWidgetStub);
        widget.vm.$emit("update:aliasedNodeData", editedAliasedNodeData);
        await wrapper.vm.$nextTick();

        expect(widget.props("aliasedNodeData")).toEqual(editedAliasedNodeData);
        expect(wrapper.emitted("update:modelValue")?.[0]).toEqual([
            {
                type: "LITERAL",
                value: editedAliasedNodeData.node_value,
                display_value: "Barcelone",
            },
        ]);
    });

    it("searches only the language the widget's picker shows", async () => {
        const wrapper = mount(ClauseOperandBuilder, {
            props: {
                subjectTerminalNode,
                subjectTerminalGraph,
                modelValue: null,
            },
            global: {
                stubs: { GenericWidget: GenericWidgetStub },
            },
        });
        const nodeValue = {
            en: { value: "Barcelona", direction: "ltr" },
            fr: { value: "Barcelone", direction: "ltr" },
        };

        const widget = wrapper.findComponent(GenericWidgetStub);
        widget.vm.$emit("update:selectedLanguage", "en");
        widget.vm.$emit("update:aliasedNodeData", {
            node_value: nodeValue,
            display_value: "Barcelona",
            details: [],
        });
        widget.vm.$emit("update:selectedLanguage", "fr");
        await wrapper.vm.$nextTick();

        expect(wrapper.emitted("update:modelValue")).toEqual([
            [
                {
                    type: "LITERAL",
                    value: { en: nodeValue.en },
                    display_value: "Barcelona",
                },
            ],
            [
                {
                    type: "LITERAL",
                    value: { fr: nodeValue.fr },
                    display_value: "Barcelone",
                },
            ],
        ]);
    });
});

const TextWidgetStub = {
    name: "GenericWidget",
    template: '<div><input class="text-field" type="text" /></div>',
};

const LateTextWidgetStub = {
    name: "GenericWidget",
    setup(): { isLoaded: ReturnType<typeof ref<boolean>> } {
        const isLoaded = ref(false);
        onMounted(() => {
            void Promise.resolve().then(() => {
                isLoaded.value = true;
            });
        });
        return { isLoaded };
    },
    template:
        '<div><input v-if="isLoaded" class="text-field" type="text" /></div>',
};

const HiddenInputFirstWidgetStub = {
    name: "GenericWidget",
    template: `
        <div>
            <input type="hidden" />
            <div class="p-hidden-accessible"><input class="hidden-field" /></div>
            <input class="text-field" type="text" />
        </div>
    `,
};

describe("ClauseOperandBuilder autofocus", () => {
    afterEach(() => {
        document.body.innerHTML = "";
    });

    function mountWithWidget(
        widgetStub: object,
        shouldAutofocus: boolean,
    ): ReturnType<typeof mount> {
        return mount(ClauseOperandBuilder, {
            attachTo: document.body,
            props: {
                subjectTerminalNode,
                subjectTerminalGraph,
                modelValue: null,
                shouldAutofocus,
            },
            global: {
                stubs: { GenericWidget: widgetStub },
            },
        });
    }

    it("focuses the widget's text input when asked to", async () => {
        const wrapper = mountWithWidget(TextWidgetStub, true);
        await flushPromises();

        expect(document.activeElement).toBe(
            wrapper.find(".text-field").element,
        );
        wrapper.unmount();
    });

    it("waits for a widget that renders its input later", async () => {
        const wrapper = mountWithWidget(LateTextWidgetStub, true);
        expect(wrapper.find(".text-field").exists()).toBe(false);

        await flushPromises();

        expect(document.activeElement).toBe(
            wrapper.find(".text-field").element,
        );
        wrapper.unmount();
    });

    it("skips hidden and screen-reader-only inputs", async () => {
        const wrapper = mountWithWidget(HiddenInputFirstWidgetStub, true);
        await flushPromises();

        expect(document.activeElement).toBe(
            wrapper.find(".text-field").element,
        );
        wrapper.unmount();
    });

    it("leaves focus alone when not asked to", async () => {
        const wrapper = mountWithWidget(TextWidgetStub, false);
        await flushPromises();

        expect(document.activeElement).not.toBe(
            wrapper.find(".text-field").element,
        );
        wrapper.unmount();
    });
});
