import type {
    BlockTool,
    BlockToolConstructorOptions,
    ToolboxConfig,
} from "@editorjs/editorjs";
import type { API, BlockAPI } from "@editorjs/editorjs";

/**
 * Demo of a custom Editor.js block tool: a multi-image gallery.
 *
 * The data model is a plain JSON object (`{ images: [{ url, caption }] }`),
 * stored as-is in the block document. Images are added one at a time through
 * the FTB media library picker injected via the tool `config` (the same
 * `pickImage` callback the component already receives).
 *
 * Every mutation re-renders the block through `blocks.update(id, data)`,
 * which fires Editor.js's `'block-changed'` event → `onChange` → the editor
 * component's debounced save, so the JSON is persisted like any edit.
 */

export interface GalleryImage {
    url: string;
    caption?: string;
}

export interface GalleryData {
    images: GalleryImage[];
}

export interface GalleryConfig {
    pickImage?: (insert: (url: string, alt?: string) => void) => void;
}

const GALLERY_ICON =
    `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="9" height="11" rx="2"/><rect x="13" y="2" width="9" height="5" rx="2"/><rect x="13" y="11" width="9" height="11" rx="2"/></svg>`;

export default class EditorJsGallery implements BlockTool {
    static readonly toolbox: ToolboxConfig = {
        title: "Galerie",
        icon: GALLERY_ICON,
    };

    static get isReadOnlySupported(): boolean {
        return true;
    }

    private _data: GalleryData;
    private readonly api: API;
    private readonly block: BlockAPI;
    private readonly config: GalleryConfig;
    private readonly readOnly: boolean;
    private wrapper: HTMLDivElement | undefined;

    constructor({
        data,
        config,
        api,
        block,
        readOnly,
    }: BlockToolConstructorOptions<GalleryData, GalleryConfig>) {
        this.api = api;
        this.block = block;
        this.config = config ?? {};
        this.readOnly = readOnly;
        this._data = this.normalize(data);
    }

    get data(): GalleryData {
        return this._data;
    }

    render(): HTMLElement {
        const wrapper = document.createElement("div");
        wrapper.className = "ej-gallery";
        this.wrapper = wrapper;
        this.populate();
        return wrapper;
    }

    save(): GalleryData {
        return this._data;
    }

    /** Re-render + persist via blocks.update (fires onChange → debounced save). */
    private commit(images: GalleryImage[]): void {
        this._data = { images };
        void this.api.blocks.update(this.block.id, { images });
    }

    private normalize(data: GalleryData | undefined): GalleryData {
        const images = Array.isArray(data?.images)
            ? data.images.filter(
                (img) =>
                    img && typeof img === "object" &&
                    typeof img.url === "string",
            )
            : [];
        return { images };
    }

    private populate(): void {
        const wrapper = this.wrapper;
        if (!wrapper) return;

        wrapper.innerHTML = "";

        for (const image of this._data.images) {
            const figure = document.createElement("figure");
            figure.className = "ej-gallery__item";

            const img = document.createElement("img");
            img.src = image.url;
            img.alt = image.caption ?? "";
            figure.appendChild(img);

            if (image.caption?.trim()) {
                const figcaption = document.createElement("figcaption");
                figcaption.textContent = image.caption;
                figure.appendChild(figcaption);
            }

            if (!this.readOnly) {
                const remove = document.createElement("button");
                remove.type = "button";
                remove.className = "ej-gallery__remove";
                remove.setAttribute(
                    "aria-label",
                    "Șterge imaginea din galerie",
                );
                remove.innerHTML =
                    '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
                remove.addEventListener("click", (event: MouseEvent) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const index = this._data.images.indexOf(image);
                    if (index !== -1) {
                        this.commit(
                            this._data.images.filter((_, i) => i !== index),
                        );
                    }
                });
                figure.appendChild(remove);
            }

            wrapper.appendChild(figure);
        }

        if (!this.readOnly && this.config.pickImage) {
            const add = document.createElement("button");
            add.type = "button";
            add.className = "ej-gallery__add";
            add.innerHTML =
                '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>Adaugă imagine';
            add.setAttribute("aria-label", "Adaugă o imagine în galerie");
            add.addEventListener("click", (event: MouseEvent) => {
                event.preventDefault();
                event.stopPropagation();
                this.config.pickImage?.((url, alt) => {
                    this.commit([...this._data.images, {
                        url,
                        caption: alt ?? "",
                    }]);
                });
            });
            wrapper.appendChild(add);
        }
    }
}
