import { test } from "node:test";
import assert from "node:assert/strict";
import {
    addAtlasResponsiveImagesToHtml,
    atlasIdFromUrl,
    createAtlasImageSources,
} from "../src/lib/utils/atlasImage.ts";

test("builds responsive Atlas candidates with actual output widths", () => {
    const result = createAtlasImageSources(
        "https://media.example.test/media/asset123/w1280?g=3",
        500,
    );

    assert.equal(
        result.src,
        "https://media.example.test/media/asset123/w720?g=3",
    );
    assert.equal(
        result.srcset,
        [
            "https://media.example.test/media/asset123/w320?g=3 320w",
            "https://media.example.test/media/asset123/w400?g=3 400w",
            "https://media.example.test/media/asset123/w720?g=3 500w",
        ].join(", "),
    );
});

test("uses relative URLs, keeps generations, and collapses upscale profiles", () => {
    const result = createAtlasImageSources("/media/asset456/w1280?g=2", 240);
    assert.equal(result.src, "/media/asset456/w320?g=2");
    assert.equal(result.srcset, "/media/asset456/w320?g=2 240w");
});

test("does not invent a srcset when intrinsic width is unknown", () => {
    assert.deepEqual(
        createAtlasImageSources("/media/asset789/w1280?g=1"),
        { src: "/media/asset789/w720?g=1" },
    );
    assert.deepEqual(
        createAtlasImageSources("/media/asset789/w1280?g=1", null, 48),
        { src: "/media/asset789/w320?g=1" },
    );
});

test("leaves non-Atlas URLs untouched", () => {
    assert.deepEqual(
        createAtlasImageSources("https://images.example.test/photo.jpg", 1600),
        { src: "https://images.example.test/photo.jpg" },
    );
    assert.equal(atlasIdFromUrl("https://images.example.test/photo.jpg"), null);
});

test("adds generated responsive attributes to server-rendered HTML images", () => {
    const html =
        '<figure><img src="/media/asset321/w1280?g=1" alt="Photo"/></figure>';
    const dimensions = new Map([["asset321", { width: 1200, height: 800 }]]);

    assert.equal(
        addAtlasResponsiveImagesToHtml(html, dimensions),
        '<figure><img src="/media/asset321/w720?g=1" alt="Photo" data-full-url="/media/asset321/w1280?g=1" srcset="/media/asset321/w320?g=1 320w, /media/asset321/w400?g=1 400w, /media/asset321/w720?g=1 720w, /media/asset321/w1100?g=1 1100w, /media/asset321/w1280?g=1 1200w" sizes="(max-width: 1279px) 100vw, 1232px" width="1200" height="800" loading="lazy" decoding="async"/></figure>',
    );
});
