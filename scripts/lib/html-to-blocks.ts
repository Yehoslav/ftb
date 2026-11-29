/// <reference lib="deno.ns" />
/// <reference lib="dom" />

// Converts legacy HTML content into an Editor.js block document.
//
// This is a one-off migration helper, not app code: after the conversion the
// database stores block JSON everywhere, and the editor no longer converts on
// open. The output is deliberately *sanitizer-stable*: Editor.js runs its
// sanitizer over every block when it saves, so anything the sanitizer would
// remove (images inside paragraph text, nested paragraphs, styles) is
// restructured into real blocks here instead of being left to disappear on the
// first edit.
//
// Tag rules, matching the sanitize config in EditorJsEditor.svelte:
//   allowed inline   b i u s strong em mark code br a
//   allowed on <a>   href, target="_blank", rel="nofollow noopener noreferrer"
//   dropped          style, script, head, svg, template, meta, link, title
//   unwrapped        every other inline tag (span, font, small, ...)
//   blocks           p/div/h2-h6/ul/ol/blockquote/figure/table/pre/hr/iframe
//
// Images always become image/gallery blocks, never paragraph text. Runs of
// images that are only separated by whitespace or <br> become one gallery
// block, which keeps the Elementor logo grid and the existing galleries
// editable as a unit.

import { parseHTML } from "npm:linkedom@0.18.5";

export interface EditorjsBlock {
    id?: string;
    type: string;
    data: Record<string, unknown>;
}

export interface EditorjsData {
    time?: number;
    blocks: EditorjsBlock[];
}

export interface ConversionResult {
    data: EditorjsData;
    warnings: string[];
}

const ALLOWED_INLINE = new Set([
    "b",
    "strong",
    "i",
    "em",
    "u",
    "s",
    "mark",
    "code",
    "br",
    "a",
]);

const SKIP_TAGS = new Set([
    "style",
    "script",
    "head",
    "noscript",
    "svg",
    "template",
    "meta",
    "link",
    "title",
    "base",
]);

const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

/** Block-level media: when a container holds any of these it is unwrapped. */
const BLOCK_MEDIA =
    "img, iframe, figure, table, ul, ol, blockquote, hr, pre, h1, h2, h3, h4, h5, h6";

const GALLERY_CLASSES = ["gallery", "wp-block-gallery"];

const YOUTUBE_RE =
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/;

/** Relative, http(s), mailto and tel links survive; javascript:/data: do not. */
function safeHref(raw: string | null): string | null {
    const href = (raw ?? "").trim();
    if (!href) return null;
    if (/^(javascript|data|vbscript):/i.test(href)) return null;
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) && !/^https?:/i.test(href)) {
        // mailto:, tel: — keep; anything else with a scheme is dropped.
        if (!/^(mailto|tel):/i.test(href)) return null;
    }
    return href;
}

function escapeText(value: string): string {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(
        />/g,
        "&gt;",
    );
}

function escapeAttr(value: string): string {
    return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(
        /</g,
        "&lt;",
    );
}

/** True when the HTML still has characters a reader would see. */
function visible(html: string): boolean {
    return html
        .replace(/<[^>]*>/g, "")
        .replace(/&[a-z#0-9]+;/gi, " ")
        .replace(/[\s\u00a0\u200b]+/g, "")
        .length > 0;
}

export function htmlToBlocks(html: string): ConversionResult {
    const { document } = parseHTML("<html><body></body></html>") as unknown as {
        document: Document;
    };
    const template = document.createElement("template");
    template.innerHTML = html;

    const blocks: EditorjsBlock[] = [];
    const warnings: string[] = [];

    let buffer: string[] = [];
    let run: Array<{ url: string; caption: string }> = [];

    const push = (type: string, data: Record<string, unknown>) => {
        blocks.push({ type, data });
    };

    const flushRun = () => {
        if (run.length === 1) {
            push("image", {
                file: { url: run[0].url },
                caption: run[0].caption,
                withBorder: false,
                withBackground: false,
                stretched: false,
            });
        } else if (run.length > 1) {
            push("gallery", { images: run });
        }
        run = [];
    };

    const flushText = () => {
        const pending = buffer.join("").trim();
        buffer = [];
        if (!visible(pending)) return;
        flushRun();
        push("paragraph", { text: pending });
    };

    const flushAll = () => {
        flushText();
        flushRun();
    };

    function captionFor(img: Element): string {
        const figure = img.closest("figure");
        const figcaption = figure?.querySelector("figcaption");
        return (figcaption?.textContent ?? img.getAttribute("alt") ?? "")
            .trim();
    }

    function addImage(img: Element) {
        const url = (img.getAttribute("src") ?? "").trim();
        if (!url) {
            warnings.push("image without src dropped");
            return;
        }
        const pending = buffer.join("");
        buffer = [];
        if (visible(pending)) {
            flushRun();
            push("paragraph", { text: pending.trim() });
        }
        run.push({ url, caption: captionFor(img) });
    }

    function serializeNode(node: Node): string {
        if (node.nodeType === 3) {
            return escapeText(node.textContent ?? "");
        }
        if (node.nodeType !== 1) return "";
        const el = node as Element;
        const tag = (el.tagName ?? "").toLowerCase();

        if (SKIP_TAGS.has(tag) || tag === "img") return "";
        if (tag === "br") return "<br>";

        const children = serializeChildren(el);

        if (tag === "a") {
            const href = safeHref(el.getAttribute("href"));
            if (!href) return children;
            let attrs = ` href="${escapeAttr(href)}"`;
            if (el.getAttribute("target") === "_blank") {
                attrs += ` target="_blank"`;
            }
            if (
                el.getAttribute("rel") === "nofollow noopener noreferrer"
            ) {
                attrs += ` rel="nofollow noopener noreferrer"`;
            }
            return `<a${attrs}>${children}</a>`;
        }

        if (ALLOWED_INLINE.has(tag)) {
            const name = tag === "s" ? "s" : tag;
            return `<${name}>${children}</${name}>`;
        }

        // Unknown inline tag: unwrap, like Editor.js's sanitizer does.
        return children;
    }

    function serializeChildren(parent: Node): string {
        return Array.from(parent.childNodes).map(serializeNode).join("");
    }

    function listItems(list: Element): unknown[] {
        const items: unknown[] = [];
        for (const li of Array.from(list.querySelectorAll(":scope > li"))) {
            const nested = Array.from(
                li.querySelectorAll(":scope > ul, :scope > ol"),
            );
            const own = Array.from(li.childNodes)
                .filter((child) => {
                    if (child.nodeType !== 1) return true;
                    const tag = ((child as Element).tagName ?? "")
                        .toLowerCase();
                    return tag !== "ul" && tag !== "ol";
                })
                .map(serializeNode)
                .join("")
                .trim();

            const children = nested.flatMap((child) => listItems(child));
            if (children.length > 0) {
                items.push({ content: own, meta: {}, items: children });
            } else if (visible(own)) {
                items.push({ content: own, meta: {}, items: [] });
            }
        }
        return items;
    }

    function embedBlock(iframe: Element) {
        const src = (iframe.getAttribute("src") ?? "").trim();
        const youtube = src.match(YOUTUBE_RE);
        const embed = youtube
            ? `https://www.youtube.com/embed/${youtube[1]}`
            : src;
        push("embed", {
            service: youtube ? "youtube" : "generic",
            source: src,
            embed,
            width: Number(iframe.getAttribute("width")) || 640,
            height: Number(iframe.getAttribute("height")) || 360,
            caption: "",
        });
    }

    function pushGallery(images: Element[]) {
        const entries = images
            .map((img) => ({
                url: (img.getAttribute("src") ?? "").trim(),
                caption: captionFor(img),
            }))
            .filter((entry) => entry.url);
        if (entries.length === 0) return;
        flushRun();
        if (entries.length === 1) {
            push("image", {
                file: { url: entries[0].url },
                caption: entries[0].caption,
                withBorder: false,
                withBackground: false,
                stretched: false,
            });
            return;
        }
        push("gallery", { images: entries });
    }

    function pushFigure(figure: Element) {
        const iframe = figure.querySelector("iframe");
        if (iframe) {
            embedBlock(iframe);
            return;
        }
        const images = Array.from(figure.querySelectorAll("img"));
        if (images.length > 0) {
            pushGallery(images);
            return;
        }
        const inline = serializeChildren(figure).trim();
        if (visible(inline)) push("paragraph", { text: inline });
    }

    function pushTable(table: Element) {
        const rows: string[][] = [];
        let withHeadings = false;
        const trs = table.querySelectorAll(
            ":scope > thead > tr, :scope > tbody > tr, :scope > tr, :scope > tfoot > tr",
        );
        for (const tr of Array.from(trs)) {
            const cells: string[] = [];
            const tds = tr.querySelectorAll(":scope > th, :scope > td");
            for (const cell of Array.from(tds)) {
                if ((cell.tagName ?? "").toLowerCase() === "th") {
                    withHeadings = true;
                }
                cells.push(serializeChildren(cell).trim());
            }
            if (cells.length > 0) rows.push(cells);
        }
        push("table", { content: rows, withHeadings });
    }

    function walk(node: Node): void {
        if (node.nodeType === 3) {
            buffer.push(escapeText(node.textContent ?? ""));
            return;
        }
        if (node.nodeType !== 1) return;

        const el = node as Element;
        const tag = (el.tagName ?? "").toLowerCase();
        if (SKIP_TAGS.has(tag)) return;

        if (tag === "br") {
            buffer.push("<br>");
            return;
        }
        if (tag === "img") {
            addImage(el);
            return;
        }

        const isGallery = GALLERY_CLASSES.some((name) =>
            el.classList?.contains(name)
        );
        if (tag !== "li" && isGallery) {
            const images = Array.from(el.querySelectorAll("img"));
            if (images.length > 1) {
                flushAll();
                pushGallery(images);
                return;
            }
        }

        if (HEADINGS.has(tag)) {
            flushAll();
            const text = serializeChildren(el).trim();
            if (visible(text)) {
                push("header", { text, level: Number(tag[1]) });
            }
            return;
        }

        if (tag === "ul" || tag === "ol") {
            flushAll();
            const items = listItems(el);
            if (items.length > 0) {
                push("list", {
                    style: tag === "ul" ? "unordered" : "ordered",
                    meta: {},
                    items,
                });
            }
            return;
        }

        if (tag === "blockquote") {
            flushAll();
            const text = serializeChildren(el).trim();
            if (visible(text)) push("quote", { text, alignment: "left" });
            return;
        }

        if (tag === "figure") {
            flushAll();
            pushFigure(el);
            return;
        }

        if (tag === "table") {
            flushAll();
            pushTable(el);
            return;
        }

        if (tag === "iframe") {
            flushAll();
            embedBlock(el);
            return;
        }

        if (tag === "hr") {
            flushAll();
            push("delimiter", {});
            return;
        }

        if (tag === "pre") {
            flushAll();
            push("code", { text: el.textContent ?? "" });
            return;
        }

        const hasMedia = el.querySelector(BLOCK_MEDIA) !== null;
        if (hasMedia) {
            // A container of block-level content (p with images, div, section,
            // a link wrapping an image): unwrap so each part keeps its block.
            if (ALLOWED_INLINE.has(tag) || tag === "span") {
                if (tag === "a") warnings.push("link wrapping media dropped");
                flushText();
                Array.from(el.childNodes).forEach(walk);
            } else {
                flushAll();
                Array.from(el.childNodes).forEach(walk);
                flushAll();
            }
            return;
        }

        if (tag === "p") {
            flushText();
            const text = serializeChildren(el).trim();
            if (visible(text)) push("paragraph", { text });
            return;
        }

        if (ALLOWED_INLINE.has(tag)) {
            buffer.push(serializeNode(el));
            return;
        }

        // Plain block container (div, section, article, ...) with inline text.
        flushText();
        const text = serializeChildren(el).trim();
        if (visible(text)) push("paragraph", { text });
    }

    Array.from(template.content.childNodes).forEach(walk);
    flushAll();

    const trimmed = blocks.filter((block) => {
        if (block.type !== "paragraph") return true;
        return visible(String(block.data.text ?? ""));
    });

    return {
        data: { time: Date.now(), blocks: trimmed },
        warnings,
    };
}
