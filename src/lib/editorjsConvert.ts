/**
 * Bidirectional conversion between raw HTML and Editor.js block JSON.
 *
 * Editor.js stores content as a JSON block document; the DB `content`
 * column stores that JSON once a post has been edited with the new
 * editor. Existing WordPress and earlier HTML articles stay as legacy HTML
 * until first edited (lazy, one-time conversion). This module is pure and
 * DOM-free (except htmlToBlocks, which needs a browser) so it runs on
 * both the client (editor load) and the server (public render).
 */

export interface EditorjsBlock {
    id?: string;
    type: string;
    data: Record<string, unknown>;
}

export interface EditorjsData {
    time?: number;
    version?: string;
    blocks: EditorjsBlock[];
}

/** Tries to parse `content` as an Editor.js block document. */
export function parseBlocks(content: string | null | undefined): EditorjsData | null {
    if (!content) return null;
    try {
        const parsed = JSON.parse(content) as EditorjsData;
        if (parsed && Array.isArray(parsed.blocks)) return parsed;
    } catch {
        // not JSON — legacy HTML
    }
    return null;
}

/** Normalize Editor.js inline tags (b/i) to semantic HTML tags. */
function semanticInline(text: string): string {
    if (typeof text !== "string") return "";
    return text
        .replace(/<b(?=[\s>])/g, "<strong")
        .replace(/<\/b>/g, "</strong>")
        .replace(/<i(?=[\s>])/g, "<em")
        .replace(/<\/i>/g, "</em>");
}

function textOf(data: Record<string, unknown>): string {
    return typeof data.text === "string" ? data.text : "";
}

function escapeAttr(value: string): string {
    return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/** Renders an Editor.js block document to HTML for the public site. */
export function blocksToHtml(data: EditorjsData): string {
    return (data.blocks ?? [])
        .map((block): string => {
            const d = block.data;
            switch (block.type) {
                case "paragraph":
                    return `<p>${semanticInline(textOf(d))}</p>`;
                case "header": {
                    const level = Math.min(6, Math.max(1, Number(d.level) || 2));
                    return `<h${level}>${semanticInline(textOf(d))}</h${level}>`;
                }
                case "list": {
                    const tag = d.style === "ordered" ? "ol" : "ul";
                    const renderItems = (items: unknown[]): string =>
                        (Array.isArray(items) ? items : [])
                            .map((item) => {
                                if (typeof item === "string") {
                                    return `<li>${semanticInline(item)}</li>`;
                                }
                                const node = (item ?? {}) as {
                                    content?: unknown;
                                    items?: unknown;
                                };
                                const text = typeof node.content === "string"
                                    ? node.content
                                    : "";
                                const children = renderItems(
                                    Array.isArray(node.items) ? node.items : [],
                                );
                                const nested = children
                                    ? `<${tag}>${children}</${tag}>`
                                    : "";
                                return `<li>${semanticInline(text)}${nested}</li>`;
                            })
                            .join("");
                    return `<${tag}>${renderItems(
                        Array.isArray(d.items) ? d.items : [],
                    )}</${tag}>`;
                }
                case "quote":
                    return `<blockquote>${semanticInline(textOf(d))}</blockquote>`;
                case "image": {
                    const url = (d.file as { url?: string } | undefined)?.url ?? "";
                    const caption = typeof d.caption === "string" ? d.caption : "";
                    const alt = escapeAttr(caption);
                    const src = escapeAttr(url);
                    if (caption.trim()) {
                        return `<figure><img src="${src}" alt="${alt}"/><figcaption>${caption}</figcaption></figure>`;
                    }
                    return `<img src="${src}" alt=""/>`;
                }
                case "gallery": {
                    const images = (Array.isArray(d.images) ? d.images : [])
                        .map((item): { url: string; caption: string } => {
                            if (typeof item === "string") return { url: item, caption: "" };
                            const img = (item ?? {}) as {
                                url?: unknown;
                                caption?: unknown;
                            };
                            return {
                                url: typeof img.url === "string" ? img.url : "",
                                caption: typeof img.caption === "string" ? img.caption : "",
                            };
                        })
                        .filter((img) => img.url);
                    const figures = images
                        .map((img) => {
                            const src = escapeAttr(img.url);
                            const alt = escapeAttr(img.caption);
                            return img.caption.trim()
                                ? `<figure><img src="${src}" alt="${alt}"/><figcaption>${img.caption}</figcaption></figure>`
                                : `<figure><img src="${src}" alt=""/></figure>`;
                        })
                        .join("");
                    return `<div class="gallery">${figures}</div>`;
                }
                case "embed": {
                    const embed = typeof d.embed === "string" ? d.embed : "";
                    const width = Number(d.width) || 640;
                    const height = Number(d.height) || 360;
                    if (!embed) return "";
                    return (
                        `<figure><iframe src="${escapeAttr(embed)}" width="${width}" height="${height}" ` +
                        `frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" ` +
                        `allowfullscreen="allowfullscreen"></iframe></figure>`
                    );
                }
                case "table": {
                    const content = Array.isArray(d.content)
                        ? (d.content as unknown[][])
                        : [];
                    const withHeadings = d.withHeadings === true;
                    const rows = content
                        .map((row, ri) => {
                            const cells = (row as unknown[]).map((cell, ci) => {
                                const tag = withHeadings && ri === 0 ? "th" : "td";
                                return `<${tag}>${semanticInline(String(cell ?? ""))}</${tag}>`;
                            }).join("");
                            return `<tr>${cells}</tr>`;
                        })
                        .join("");
                    return `<table><tbody>${rows}</tbody></table>`;
                }
                case "delimiter":
                    return "<hr/>";
                case "checklist": {
                    const items = Array.isArray(d.items)
                        ? (d.items as { text: unknown; checked: boolean }[]).map(
                              (it) =>
                                  `<li>${it.checked ? "☑ " : "☐ "}${
                                      semanticInline(
                                          typeof it.text === "string" ? it.text : "",
                                      )
                                  }</li>`,
                          ).join("")
                        : "";
                    return `<ul>${items}</ul>`;
                }
                case "code":
                    return `<pre><code>${textOf(d)}</code></pre>`;
                default:
                    return "";
            }
        })
        .join("");
}

/** Renders `content` for the public site: JSON blocks → HTML, else as-is. */
export function contentToRenderHtml(
    content: string | null | undefined,
): string {
    if (content == null) return "";
    const blocks = parseBlocks(content);
    return blocks ? blocksToHtml(blocks) : content;
}

const YOUTUBE_RE =
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/;

/** Top-level elements that carry no readable article content. */
const SKIP_TAGS = new Set(["style", "script", "head", "noscript", "svg", "template"]);

/** Editor.js core + tools run in the browser; this helper needs `document`. */
export function htmlToBlocks(html: string): EditorjsData {
    const template = document.createElement("template");
    template.innerHTML = html;

    const blocks: EditorjsBlock[] = [];

    const push = (type: string, data: Record<string, unknown>) => {
        blocks.push({ type, data });
    };

    const pushGallery = (imgs: NodeListOf<HTMLImageElement>) => {
        const images = Array.from(imgs)
            .map((img) => {
                const item = img.closest("figure, li");
                const figcaption = item?.querySelector("figcaption");
                return {
                    url: img.getAttribute("src") ?? "",
                    caption:
                        figcaption?.textContent?.trim() ??
                        img.getAttribute("alt") ??
                        "",
                };
            })
            .filter((img) => img.url);
        if (images.length > 1) push("gallery", { images });
    };

    const walk = (node: Node) => {
        if (node.nodeType === Node.TEXT_NODE) {
            const text = (node.textContent ?? "").trim();
            if (text) push("paragraph", { text });
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        const el = node as HTMLElement;
        const tag = el.tagName.toLowerCase();

        if (SKIP_TAGS.has(tag)) return;

        // Gallery containers (our own `.gallery` and legacy WordPress
        // `.wp-block-gallery`), except the inner `li` items themselves.
        if (
            tag !== "li" &&
            (el.classList.contains("gallery") || el.classList.contains("wp-block-gallery"))
        ) {
            const imgs = el.querySelectorAll("img");
            if (imgs.length > 1) {
                pushGallery(imgs);
                return;
            }
        }

        switch (tag) {
            case "p":
                push("paragraph", { text: el.innerHTML });
                break;
            case "h2":
            case "h3":
            case "h4":
            case "h5":
            case "h6":
                push("header", {
                    text: el.innerHTML,
                    level: Number(tag[1]),
                });
                break;
            case "ul":
            case "ol":
                push("list", {
                    style: tag === "ul" ? "unordered" : "ordered",
                    items: Array.from(el.querySelectorAll(":scope > li")).map(
                        (li) => (li as HTMLElement).innerHTML,
                    ),
                });
                break;
            case "blockquote":
                push("quote", { text: el.innerHTML, alignment: "left" });
                break;
            case "img":
                push("image", {
                    file: { url: el.getAttribute("src") ?? "" },
                    caption: el.getAttribute("alt") ?? "",
                    withBorder: false,
                    withBackground: false,
                    stretched: false,
                });
                break;
            case "figure": {
                const imgs = el.querySelectorAll("img");
                if (imgs.length > 1) {
                    pushGallery(imgs);
                    break;
                }
                const img = el.querySelector("img");
                const iframe = el.querySelector("iframe");
                if (iframe) {
                    embedFromIframe(iframe as HTMLIFrameElement, push);
                } else if (img) {
                    const figcaption = el.querySelector("figcaption");
                    push("image", {
                        file: { url: img.getAttribute("src") ?? "" },
                        caption: figcaption?.textContent ?? img.getAttribute("alt") ?? "",
                        withBorder: false,
                        withBackground: false,
                        stretched: false,
                    });
                } else {
                    push("paragraph", { text: el.innerHTML });
                }
                break;
            }
            case "iframe":
                embedFromIframe(el as HTMLIFrameElement, push);
                break;
            case "table": {
                const rows: string[][] = [];
                let withHeadings = false;
                el.querySelectorAll(":scope > thead > tr, :scope > tbody > tr, :scope > tr")
                    .forEach((tr) => {
                        const cells = Array.from((tr as HTMLElement).querySelectorAll(":scope > th, :scope > td")).map(
                            (c) => (c as HTMLElement).innerHTML,
                        );
                        if ((tr as HTMLElement).querySelector(":scope > th")) {
                            withHeadings = true;
                        }
                        rows.push(cells);
                    });
                push("table", { content: rows, withHeadings });
                break;
            }
            case "hr":
                push("delimiter", {});
                break;
            case "div": {
                const iframe = el.querySelector("iframe");
                if (iframe) {
                    embedFromIframe(iframe as HTMLIFrameElement, push);
                } else if (
                    el.querySelector(
                        "p, ul, ol, h2, h3, h4, h5, h6, blockquote, figure, table, img, iframe, hr",
                    )
                ) {
                    // Wrapper around block-level content — unwrap it so the
                    // inner blocks keep their own structure.
                    Array.from(el.childNodes).forEach(walk);
                } else if (el.innerHTML.trim()) {
                    push("paragraph", { text: el.innerHTML });
                }
                break;
            }
            default: {
                if (el.textContent?.trim()) push("paragraph", { text: el.innerHTML });
            }
        }
    };

    const embedFromIframe = (
        iframe: HTMLIFrameElement,
        insert: (type: string, data: Record<string, unknown>) => void,
    ) => {
        const src = iframe.getAttribute("src") ?? "";
        const youtube = src.match(YOUTUBE_RE);
        const embed = youtube
            ? `https://www.youtube.com/embed/${youtube[1]}`
            : src;
        insert("embed", {
            service: youtube ? "youtube" : "generic",
            source: src,
            embed,
            width: Number(iframe.getAttribute("width")) || 640,
            height: Number(iframe.getAttribute("height")) || 360,
            caption: "",
        });
    };

    template.content.childNodes.forEach(walk);

    const trimmed = blocks.filter(
        (b) =>
            b.type !== "paragraph" ||
            (typeof b.data.text === "string" && b.data.text.trim().length > 0),
    );

    // `version` is optional and filled in by Editor.js itself on save; leaving
    // it out avoids a second hardcoded copy of the package version.
    return { time: Date.now(), blocks: trimmed };
}