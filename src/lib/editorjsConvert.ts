import {
    addAtlasResponsiveImagesToHtml,
    type IntrinsicImageDimensions,
} from "$lib/utils/atlasImage";

/**
 * Rendering for content stored as an Editor.js block document.
 *
 * Every `content` column holds block JSON: the legacy HTML was converted once
 * with `deno task content:to-blocks`, and the editor no longer converts on
 * open. The HTML branch in `contentToRenderHtml` only guards a row
 * that was never converted, so it still renders instead of disappearing; it is
 * not a supported storage format.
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
export function parseBlocks(
    content: string | null | undefined,
): EditorjsData | null {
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
    return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(
        /</g,
        "&lt;",
    );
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
                    const level = Math.min(
                        6,
                        Math.max(1, Number(d.level) || 2),
                    );
                    return `<h${level}>${
                        semanticInline(textOf(d))
                    }</h${level}>`;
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
                                return `<li>${
                                    semanticInline(text)
                                }${nested}</li>`;
                            })
                            .join("");
                    return `<${tag}>${
                        renderItems(
                            Array.isArray(d.items) ? d.items : [],
                        )
                    }</${tag}>`;
                }
                case "quote":
                    return `<blockquote>${
                        semanticInline(textOf(d))
                    }</blockquote>`;
                case "image": {
                    const url = (d.file as { url?: string } | undefined)?.url ??
                        "";
                    const caption = typeof d.caption === "string"
                        ? d.caption
                        : "";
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
                            if (typeof item === "string") {
                                return { url: item, caption: "" };
                            }
                            const img = (item ?? {}) as {
                                url?: unknown;
                                caption?: unknown;
                            };
                            return {
                                url: typeof img.url === "string" ? img.url : "",
                                caption: typeof img.caption === "string"
                                    ? img.caption
                                    : "",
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
                        `<figure><iframe src="${
                            escapeAttr(embed)
                        }" width="${width}" height="${height}" ` +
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
                                const tag = withHeadings && ri === 0
                                    ? "th"
                                    : "td";
                                return `<${tag}>${
                                    semanticInline(String(cell ?? ""))
                                }</${tag}>`;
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
                        ? (d.items as { text: unknown; checked: boolean }[])
                            .map(
                                (it) =>
                                    `<li>${it.checked ? "☑ " : "☐ "}${
                                        semanticInline(
                                            typeof it.text === "string"
                                                ? it.text
                                                : "",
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

/** Renders `content` for the public site: block JSON → HTML; else as-is. */
export function contentToRenderHtml(
    content: string | null | undefined,
    dimensionsByAtlasId?: ReadonlyMap<string, IntrinsicImageDimensions>,
): string {
    if (content == null) return "";
    const blocks = parseBlocks(content);
    const html = blocks ? blocksToHtml(blocks) : content;
    return dimensionsByAtlasId
        ? addAtlasResponsiveImagesToHtml(html, dimensionsByAtlasId)
        : html;
}
