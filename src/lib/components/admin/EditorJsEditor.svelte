<script lang="ts">
    import { onMount } from "svelte";
    import type { Component } from "svelte";
    import {
        Code as CodeIcon,
        Image as ImageIcon,
        Images as ImagesIcon,
        List as ListIcon,
        ListOrdered as ListOrderedIcon,
        Minus as MinusIcon,
        MonitorPlay as VideoIcon,
        Quote as QuoteIcon,
        Redo2 as RedoIcon,
        Table as TableIcon,
        Undo2 as UndoIcon,
        Upload as UploadIcon,
    } from "@lucide/svelte";
    import { parseBlocks, type EditorjsData } from "$lib/editorjsConvert";
    import type { ToolConstructable } from "@editorjs/editorjs";
    import type { TunesMenuConfigItem } from "@editorjs/editorjs/types/tools";
    import GalleryTool from "./EditorJsGallery";

    function lucideIcon(paths: string): string {
        return `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
    }

    const INLINE_ICONS = {
        bold: lucideIcon(
            '<path d="M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8"/>',
        ),
        italic: lucideIcon(
            '<line x1="19" x2="10" y1="4" y2="4"/><line x1="14" x2="5" y1="20" y2="20"/><line x1="15" x2="9" y1="4" y2="20"/>',
        ),
        underline: lucideIcon(
            '<path d="M6 4v6a6 6 0 0 0 12 0V4"/><line x1="4" x2="20" y1="20" y2="20"/>',
        ),
        marker: lucideIcon(
            '<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
        ),
        code: lucideIcon(
            '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
        ),
    };

    interface Props {
        html?: string;
        placeholder?: string;
        uploadImage?: (file: File) => Promise<string>;
        pickImage?: (insert: (url: string, alt?: string) => void) => void;
    }

    let {
        html = $bindable(""),
        placeholder = "Scrie aici…",
        uploadImage,
        pickImage,
    }: Props = $props();

    interface BlocksApi {
        getCurrentBlockIndex(): number;
        getCurrentBlock(): { id?: string } | undefined;
        update(id: string, data: Record<string, unknown>): Promise<unknown>;
        insert(
            type: string,
            data?: Record<string, unknown>,
            config?: Record<string, unknown>,
            replace?: boolean,
            id?: string,
        ): void;
        render(data: EditorjsData): Promise<void>;
    }

    interface EditorJsApi {
        save(): Promise<unknown>;
        destroy(): void;
        focus(): void;
        blocks: BlocksApi;
        caret: { setToBlock(index: number, position?: "start" | "end"): Promise<void> };
    }

    interface UndoApi {
        initialize(data: unknown): void;
        undo(): Promise<void>;
        redo(): Promise<void>;
    }

    let holder: HTMLDivElement | undefined;
    let editor: EditorJsApi | undefined;
    let undo: UndoApi | undefined = $state();
    let ready = $state(false);
    let mountError = $state("");
    let imgMenu = $state(false);
    let fileInput: HTMLInputElement | undefined;

    let syncTimer: ReturnType<typeof setTimeout> | undefined;

    function scheduleSync() {
        clearTimeout(syncTimer);
        syncTimer = setTimeout(() => {
            void (async () => {
                if (!editor) return;
                try {
                    html = JSON.stringify(await editor.save());
                } catch {
                    // ignored — mid-edit save race
                }
            })();
        }, 300);
    }

    function ensureCaret() {
        if (!editor) return;
        if (editor.blocks.getCurrentBlockIndex() === -1) {
            const last = editor.blocks.getCurrentBlockIndex();
            void editor.caret.setToBlock(last >= 0 ? last : 0, "end");
        }
    }

    function setBlockType(type: string, data: Record<string, unknown>) {
        if (!editor) return;
        ensureCaret();
        const idx = editor.blocks.getCurrentBlockIndex();
        if (idx === -1) {
            editor.blocks.insert(type, data);
        } else {
            editor.blocks.insert(type, data, undefined, true);
        }
        editor.focus();
        scheduleSync();
    }

    function insertBlock(type: string, data: Record<string, unknown>) {
        if (!editor) return;
        editor.blocks.insert(type, data);
        editor.focus();
        scheduleSync();
    }

    function undoStep() {
        void undo?.undo().then(() => editor?.focus());
    }

    function redoStep() {
        void undo?.redo().then(() => editor?.focus());
    }

    function addYoutube() {
        if (!editor) return;
        const src = window.prompt("Link YouTube:", "https://www.youtube.com/watch?v=");
        if (!src) return;
        const match =
            /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/.exec(
                src,
            );
        const embed = match
            ? `https://www.youtube.com/embed/${match[1]}`
            : src;
        insertBlock("embed", {
            service: match ? "youtube" : "generic",
            source: src,
            embed,
            width: 640,
            height: 360,
            caption: "",
        });
    }

    function insertTable() {
        setBlockType("table", {
            withHeadings: true,
            content: [
                ["", "", ""],
                ["", "", ""],
                ["", "", ""],
            ],
        });
    }

    function insertImageUrl(url: string, alt?: string) {
        insertBlock("image", {
            file: { url },
            caption: alt ?? "",
            withBorder: false,
            withBackground: false,
            stretched: false,
        });
    }

    function openImageMenu() {
        imgMenu = !imgMenu;
    }

    function uploadFromComputer() {
        imgMenu = false;
        fileInput?.click();
    }

    function useFromLibrary() {
        imgMenu = false;
        pickImage?.((url, alt) => insertImageUrl(url, alt));
    }

    async function insertFiles(files: File[]) {
        if (!uploadImage) return;
        for (const file of files) {
            if (!file.type.startsWith("image/")) continue;
            try {
                const url = await uploadImage(file);
                insertImageUrl(url, file.name);
            } catch {
                alert("Upload-ul imaginii a eșuat. Încearcă din nou.");
            }
        }
    }

    function onFileChosen(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const files = Array.from(input.files ?? []);
        if (files.length) void insertFiles(files);
        input.value = "";
    }

    const sanitize = {
        b: {},
        i: {},
        u: {},
        s: {},
        strong: {},
        em: {},
        mark: {},
        code: {},
        br: {},
        a: { href: true, target: "_blank", rel: "nofollow noopener noreferrer" },
    };

    function whenHolder(): Promise<HTMLDivElement | undefined> {
        return new Promise((resolve) => {
            let tries = 0;
            const tick = () => {
                if (holder) return resolve(holder);
                if (++tries > 20) return resolve(undefined);
                setTimeout(tick, 50);
            };
            tick();
        });
    }

function liveIsEmpty(live: { blocks?: Array<{ data?: { text?: unknown } }> }): boolean {
        const blocks = live.blocks ?? [];
        if (blocks.length === 0) return true;
        if (blocks.length > 1) return false;
        const text = blocks[0]?.data?.text;
        return typeof text !== "string" || text.replace(/<[^>]*>/g, "").trim() === "";
    }

    onMount(() => {
        let cancelled = false;

        void (async () => {
            try {
                const h = await whenHolder();
                if (cancelled || !h) {
                    if (!cancelled) {
                        mountError = "Containerul editorului nu este disponibil.";
                        console.error("[EditorJs] holder not bound");
                    }
                    return;
                }

                const [
                    { default: EditorJS },
                    { default: Paragraph },
                    { default: Header },
                    { default: List },
                    { default: Quote },
                    { default: ImageTool },
                    { default: Table },
                    { default: Embed },
                    { default: Delimiter },
                    { default: CodeTool },
                    { default: Undo },
                    inline,
                ] = await Promise.all([
                    import("@editorjs/editorjs"),
                    import("@editorjs/paragraph"),
                    import("@editorjs/header"),
                    import("@editorjs/list"),
                    import("@editorjs/quote"),
                    import("@editorjs/image"),
                    import("@editorjs/table"),
                    import("@editorjs/embed"),
                    import("@editorjs/delimiter"),
                    import("@editorjs/code"),
                    import("editorjs-undo"),
                    import("editorjs-inline-tool"),
                ]);
                if (cancelled) return;

                // Build the inline tools with Lucide icons. The generic factory
                // lets us keep Editor.js's inline behavior while replacing the
                // default icon set (the package's bold/italic icons reference an
                // SVG sprite that Editor.js does not ship).
                const createInline = inline.default;
                const LucideBoldTool = createInline({
                    sanitize: { strong: {} },
                    shortcut: "CMD+B",
                    tagName: "STRONG",
                    toolboxIcon: INLINE_ICONS.bold,
                });
                const LucideItalicTool = createInline({
                    sanitize: { em: {} },
                    shortcut: "CMD+I",
                    tagName: "EM",
                    toolboxIcon: INLINE_ICONS.italic,
                });
                const LucideUnderlineTool = createInline({
                    sanitize: { u: {} },
                    tagName: "U",
                    toolboxIcon: INLINE_ICONS.underline,
                });
                const LucideMarkerTool = createInline({
                    sanitize: { mark: {} },
                    shortcut: "CMD+SHIFT+M",
                    tagName: "MARK",
                    toolboxIcon: INLINE_ICONS.marker,
                });
                const LucideInlineCodeTool = createInline({
                    sanitize: { code: {} },
                    shortcut: "CMD+E",
                    tagName: "CODE",
                    toolboxIcon: INLINE_ICONS.code,
                });

                // Wraps @editorjs/image so the "media library" settings action
                // reliably targets this tool's own block (blocks.getCurrentBlock()
                // can be empty for a just-inserted image block).
                const LibraryImageTool = class extends ImageTool {
                    constructor(options: ConstructorParameters<typeof ImageTool>[0]) {
                        super(options);
                        // Rewire the in-block "Select an Image" button to the
                        // media library instead of the system file dialog.
                        const ui = (this as unknown as { ui?: { nodes?: { fileButton?: HTMLElement } } }).ui;
                        const btn = ui?.nodes?.fileButton;
                        if (btn) {
                            const clone = btn.cloneNode(true) as HTMLElement;
                            clone.addEventListener("click", (event: Event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                this.openLibraryPicker();
                            });
                            btn.replaceWith(clone);
                            if (ui?.nodes) ui.nodes.fileButton = clone;
                        }
                    }

                    private openLibraryPicker() {
                        const blockId = (this as unknown as { block?: { id?: string } }).block?.id;
                        if (!blockId) return;
                        pickImage?.((url, alt) => {
                            void (editor as EditorJsApi | undefined)?.blocks.update(blockId, {
                                file: { url },
                                caption: alt ?? "",
                            });
                        });
                    }

                    // Toolbox add opens the media library instead of the
                    // default system file dialog.
                    override appendCallback(): void {
                        this.openLibraryPicker();
                    }

                    override renderSettings() {
                        const items = super.renderSettings() as TunesMenuConfigItem[];
                        return items.map((item) => {
                            if ("name" in item && item.name === "library") {
                                return {
                                    ...item,
                                    onActivate: () => this.openLibraryPicker(),
                                };
                            }
                            return item;
                        });
                    }
                };

                const parsed = parseBlocks(html);
                const initial: EditorjsData = parsed ?? { blocks: [] };
                if (!parsed && (html ?? "").trim().length > 0) {
                    // Content is stored as a block document; anything else is a
                    // data problem, not something to convert on the fly.
                    console.warn(
                        "[EditorJs] content is not an Editor.js document; opening empty",
                        html?.slice(0, 120),
                    );
                }
                let mountedFallback = false;

                const instance = new EditorJS({
                    holder: h,
                    placeholder,
                    data: initial,
                    tools: {
                        paragraph: {
                            class: Paragraph as unknown as ToolConstructable,
                            inlineToolbar: true,
                            config: { preserveBlank: true },
                            sanitize,
                        },
                        header: {
                            class: Header,
                            inlineToolbar: true,
                            config: { levels: [2, 3, 4], defaultLevel: 2 },
                            sanitize,
                        },
                        list: { class: List, inlineToolbar: true, sanitize },
                        quote: { class: Quote, inlineToolbar: true, sanitize },
                        image: {
                            class: LibraryImageTool,
                            inlineToolbar: true,
                            config: {
                                buttonContent:
                                    '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:6px"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>Din biblioteca media',
                                uploader: {
                                    uploadByFile: async (file: File) => {
                                        if (!uploadImage) {
                                            throw new Error("Upload indisponibil");
                                        }
                                        const url = await uploadImage(file);
                                        return { success: 1, file: { url } };
                                    },
                                    uploadByUrl: async (url: string) => ({ success: 1, file: { url } }),
                                },
                                actions: [
                                    {
                                        name: "library",
                                        icon: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/></svg>',
                                        title: "Imagine din biblioteca media",
                                        toggle: false,
                                    },
                                ],
                            },
                        },
                        table: { class: Table as unknown as ToolConstructable, inlineToolbar: true, sanitize },
                        embed: { class: Embed, inlineToolbar: true },
                        gallery: {
                            class: GalleryTool as unknown as ToolConstructable,
                            inlineToolbar: true,
                            config: { pickImage },
                        },
                        delimiter: Delimiter,
                        code: CodeTool,
                        marker: LucideMarkerTool,
                        inlineCode: LucideInlineCodeTool,
                        bold: LucideBoldTool,
                        italic: LucideItalicTool,
                        underline: LucideUnderlineTool,
                    },
                    onChange: () => scheduleSync(),
                    onReady: () => {
                        try {
                            (undo as UndoApi) = new Undo({ editor: instance });
                            void (undo as UndoApi).initialize(initial);
                        } catch (err) {
                            console.warn("[EditorJs] undo init failed:", err);
                        }
                        confirmed();
                        // Safety net: if the initial data silently failed to
                        // render, force-render it now that the editor is up.
                        void (async () => {
                            try {
                                const live = (await instance.save()) as { blocks?: Array<{ data?: { text?: unknown } }> };
                                if (liveIsEmpty(live) && initial.blocks.length > 0) {
                                    console.warn("[EditorJs] re-rendering initial blocks");
                                    await instance.blocks.render(initial);
                                }
                            } catch {
                                // ignore
                            }
                        })();
                    },
                });

                function confirmed() {
                    if (mountedFallback) return;
                    mountedFallback = true;
                    editor = instance as unknown as EditorJsApi;
                    ready = true;
                }

                // In case onReady never fires (unlikely), the toolbar/controller
                // should still come up so the form is usable.
                setTimeout(confirmed, 1500);
            } catch (err) {
                console.error("[EditorJs] mount failed:", err);
                mountError = err instanceof Error ? err.message : String(err);
            }
        })();

        return () => {
            cancelled = true;
            clearTimeout(syncTimer);
            try {
                editor?.destroy();
            } catch {
                // already torn down
            }
            editor = undefined;
            ready = false;
        };
    });

    // Late-arriving content: if the editor is up but still empty while the
    // prop carries data (e.g. something in the parent re-resolves), render it.
    $effect(() => {
        const current = html;
        if (!editor || !ready || !current) return;
        void (async () => {
            if (!editor) return;
            try {
                const api = editor as EditorJsApi;
                const live = (await api.save()) as { blocks?: Array<{ data?: { text?: unknown } }> };
                if (liveIsEmpty(live)) {
                    const data = parseBlocks(current);
                    if (!data) return;
                    if (data.blocks.length > 0) {
                        await api.blocks.render(data);
                        try {
                            void (undo as UndoApi | undefined)?.initialize(data);
                        } catch {
                            // ignore
                        }
                    }
                }
            } catch {
                // ignored — editor mid-teardown
            }
        })();
    });

    function onDocPointerDown(event: PointerEvent) {
        const target = event.target as Node;
        if (!imgMenu || !imgWrapRef) return;
        if (!imgWrapRef.contains(target)) imgMenu = false;
    }

    function onDocKeyDown(event: KeyboardEvent) {
        if (event.key === "Escape") imgMenu = false;
    }

    $effect(() => {
        if (!imgMenu) return;
        document.addEventListener("pointerdown", onDocPointerDown);
        document.addEventListener("keydown", onDocKeyDown);
        return () => {
            document.removeEventListener("pointerdown", onDocPointerDown);
            document.removeEventListener("keydown", onDocKeyDown);
        };
    });

    let imgWrapRef = $state<HTMLDivElement>();

    interface Btn {
        title: string;
        run: () => void;
        label?: string;
        icon?: Component;
        imageMenu?: boolean;
    }

    const groups: Btn[][] = [
        [
            {
                label: "H2",
                title: "Titlu 2",
                run: () => setBlockType("header", { level: 2, text: "" }),
            },
            {
                label: "H3",
                title: "Titlu 3",
                run: () => setBlockType("header", { level: 3, text: "" }),
            },
            {
                label: "H4",
                title: "Titlu 4",
                run: () => setBlockType("header", { level: 4, text: "" }),
            },
        ],
        [
            {
                icon: ListIcon,
                title: "Listă cu puncte",
                run: () =>
                    setBlockType("list", {
                        style: "unordered",
                        items: ["Element de listă"],
                    }),
            },
            {
                icon: ListOrderedIcon,
                title: "Listă numerotată",
                run: () =>
                    setBlockType("list", {
                        style: "ordered",
                        items: ["Element de listă"],
                    }),
            },
            {
                icon: QuoteIcon,
                title: "Citat",
                run: () => setBlockType("quote", { text: "", alignment: "left" }),
            },
        ],
        [
            {
                icon: MinusIcon,
                title: "Linie orizontală",
                run: () => insertBlock("delimiter", {}),
            },
            {
                icon: TableIcon,
                title: "Inserează tabel",
                run: insertTable,
            },
            {
                icon: CodeIcon,
                title: "Cod",
                run: () => insertBlock("code", { text: "" }),
            },
        ],
        [
            {
                icon: VideoIcon,
                title: "Videoclip YouTube",
                run: addYoutube,
            },
            {
                icon: ImageIcon,
                title: "Imagine",
                imageMenu: true,
                run: openImageMenu,
            },
            {
                icon: ImagesIcon,
                title: "Galerie de imagini",
                run: () => insertBlock("gallery", { images: [] }),
            },
        ],
        [
            {
                icon: UndoIcon,
                title: "Anulează ultima modificare",
                run: undoStep,
            },
            {
                icon: RedoIcon,
                title: "Refă modificarea",
                run: redoStep,
            },
        ],
    ];
</script>

<div class="rte relative rounded-lg border border-bg-alt bg-white">
    {#if mountError}
        <div
            class="border-b border-cerry/30 bg-cerry/10 p-3 text-sm text-cerry-dark"
            role="alert"
        >
            Editorul nu a putut fi pornit:
            <code class="mt-1 block break-all">{mountError}</code>
        </div>
    {:else if ready}
        <div
            class="flex flex-wrap items-center gap-0.5 border-b border-bg-alt bg-bg p-1.5"
            role="toolbar"
            aria-label="Formatare text"
        >
            {#each groups as group, gi (gi)}
                {#if gi > 0}
                    <span class="mx-1 w-px self-stretch bg-bg-alt" aria-hidden="true"></span>
                {/if}
                {#each group as btn (btn.title)}
                    {@const Icon = btn.icon}
                    {#if btn.imageMenu}
                        <div class="relative flex" bind:this={imgWrapRef}>
                            <button
                                type="button"
                                class="inline-flex h-8 min-w-8 items-center justify-center rounded px-2 text-sm font-medium transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
                                title={btn.title}
                                aria-label={btn.title}
                                aria-haspopup="menu"
                                aria-expanded={imgMenu}
                                onclick={btn.run}
                            >
                                {#if Icon}
                                    <Icon class="h-4 w-4 shrink-0" size={16} aria-hidden="true" />
                                {:else}
                                    {btn.label}
                                {/if}
                            </button>
                            {#if imgMenu}
                                <div
                                    class="absolute left-0 top-full z-30 mt-1 w-64 rounded-lg border border-bg-alt bg-white p-1.5 shadow-lg"
                                    role="menu"
                                    aria-label="Sursa imaginii"
                                >
                                    <button
                                        type="button"
                                        role="menuitem"
                                        class="inline-flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm text-text hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
                                        onclick={uploadFromComputer}
                                    >
                                        <UploadIcon class="h-4 w-4" aria-hidden="true" />
                                        Încarcă din computer…
                                    </button>
                                    {#if pickImage}
                                        <button
                                            type="button"
                                            role="menuitem"
                                            class="inline-flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm text-text hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
                                            onclick={useFromLibrary}
                                        >
                                            <ImagesIcon class="h-4 w-4" aria-hidden="true" />
                                            Din bibliotecă media…
                                        </button>
                                    {/if}
                                </div>
                            {/if}
                        </div>
                    {:else}
                        <button
                            type="button"
                            class="inline-flex h-8 min-w-8 items-center justify-center rounded px-2 text-sm font-medium transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
                            title={btn.title}
                            aria-label={btn.title}
                            onclick={btn.run}
                        >
                            {#if Icon}
                                <Icon class="h-4 w-4 shrink-0" size={16} aria-hidden="true" />
                            {:else}
                                {btn.label}
                            {/if}
                        </button>
                    {/if}
                {/each}
            {/each}
        </div>
    {/if}

    <div class="max-h-[60vh] min-h-[22rem] overflow-y-auto overscroll-contain">
        <div bind:this={holder}></div>
    </div>

    <input
        bind:this={fileInput}
        type="file"
        accept="image/*"
        multiple
        class="hidden"
        onchange={onFileChosen}
        aria-label="Încarcă imagini"
    />
</div>

<style>
    .rte :global(.codex-editor) {
        font-size: 0.95rem;
        line-height: 1.7;
    }

    .rte :global(.codex-editor__redactor) {
        min-height: 22rem;
        padding: 1rem 1.25rem 3rem;
    }

    /* Left gutter so the + / drag handles (positioned at right:100% of the
       content column, like the Editor.js example) stay inside the editor.
       Blocks and toolbar column must share the same geometry to align.
       88px leaves breathing room around the ~70px-wide handles cluster. */
    .rte :global(.ce-block__content),
    .rte :global(.ce-toolbar__content) {
        max-width: calc(100% - 88px);
        margin: 0 0 0 88px;
    }

    .rte :global(.ce-paragraph) {
        outline: none;
        padding: 0.2em 0;
    }

    .rte :global(.ce-block__content .cdx-block) {
        padding: 0.35em 0;
    }

    .rte :global(h2),
    .rte :global(h3),
    .rte :global(h4) {
        font-weight: 700;
        line-height: 1.3;
    }

    .rte :global(h2) {
        font-size: 1.5em;
        margin: 1.2em 0 0.5em;
    }

    .rte :global(h3) {
        font-size: 1.25em;
        margin: 1em 0 0.4em;
    }

    .rte :global(h4) {
        font-size: 1.1em;
        margin: 1em 0 0.4em;
    }

    .rte :global(.cdx-list) {
        padding-left: 1.5em;
        margin: 0.6em 0;
    }

    .rte :global(.cdx-list--unordered) {
        list-style: disc;
    }

    .rte :global(.cdx-list--ordered) {
        list-style: decimal;
    }

    .rte :global(blockquote.cdx-quote) {
        border-left: 4px solid oklch(0.3848 0.141 273.69);
        padding-left: 1em;
        margin: 0.8em 0;
        color: oklch(0.45 0.02 273.69);
    }

    .rte :global(a) {
        color: oklch(0.5349 0.1375 247.85);
        text-decoration: underline;
    }

    .rte :global(code) {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.875em;
        background: oklch(0.94 0.01 90);
        padding: 0.1em 0.3em;
        border-radius: 0.25rem;
    }

    .rte :global(.ce-code__textarea) {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        background: oklch(0.15 0.02 273.69);
        color: #fff;
        min-height: 6rem;
        padding: 0.75em 1em;
        border-radius: 0.375rem;
        outline: none;
    }

    .rte :global(mark) {
        background: oklch(0.8764 0.1657 91.03 / 0.55);
        padding: 0 0.15em;
        border-radius: 0.2rem;
    }

    .rte :global(img) {
        max-width: 100%;
        height: auto;
        border-radius: 0.375rem;
    }

    .rte :global(.ej-gallery) {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 0.75rem;
        margin: 0.8em 0;
    }

    .rte :global(.ej-gallery__item) {
        position: relative;
        margin: 0;
        overflow: hidden;
        border-radius: 0.375rem;
        background: oklch(0.94 0.01 90);
    }

    .rte :global(.ej-gallery__item img) {
        display: block;
        width: 100%;
        aspect-ratio: 4 / 3;
        object-fit: cover;
        border-radius: 0;
    }

    .rte :global(.ej-gallery__item figcaption) {
        padding: 0.35rem 0.5rem;
        font-size: 0.75rem;
        color: oklch(0.45 0.02 273.69);
    }

    .rte :global(.ej-gallery__remove) {
        position: absolute;
        top: 0.4rem;
        right: 0.4rem;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 1.75rem;
        height: 1.75rem;
        border-radius: 9999px;
        border: none;
        background: oklch(0.15 0.02 273.69 / 0.75);
        color: #fff;
        cursor: pointer;
        transition: background 0.15s;
    }

    .rte :global(.ej-gallery__remove:hover) {
        background: oklch(0.6048 0.215 28.87);
    }

    .rte :global(.ej-gallery__add) {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 0.375rem;
        min-height: 7rem;
        border: 1px dashed oklch(0.45 0.02 273.69 / 0.4);
        border-radius: 0.375rem;
        background: transparent;
        color: oklch(0.45 0.02 273.69);
        font-size: 0.875rem;
        cursor: pointer;
        transition: border-color 0.15s, background 0.15s;
    }

    .rte :global(.ej-gallery__add:hover) {
        border-color: oklch(0.5349 0.1375 247.85);
        background: oklch(0.5349 0.1375 247.85 / 0.08);
        color: oklch(0.5349 0.1375 247.85);
    }

    .rte :global(.cdx-input) {
        border-color: oklch(0.94 0.01 90);
        border-radius: 0.25rem;
        font-size: 0.85em;
    }

    .rte :global(.tc-table) {
        border-collapse: collapse;
        margin: 0.8em 0;
        width: 100%;
    }

    .rte :global(.tc-cell) {
        border: 1px solid oklch(0.94 0.01 90);
        padding: 0.4em 0.6em;
        min-width: 3em;
    }

    .rte :global(.tc-cell--selected) {
        background: oklch(0.5349 0.1375 247.85 / 0.12);
    }

    .rte :global(.tc-row--heading .tc-cell) {
        background: oklch(0.97 0.01 90);
        font-weight: 600;
    }

    .rte :global(hr) {
        margin: 1.5em 0;
        border: none;
        border-top: 1px solid oklch(0.94 0.01 90);
    }

    .rte :global(iframe) {
        max-width: 100%;
        border-radius: 0.375rem;
    }
</style>