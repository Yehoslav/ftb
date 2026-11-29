import { test } from "node:test";
import assert from "node:assert/strict";
import { matchAtlasRegex } from "../src/lib/server/mediaMatch.ts";

test("an Atlas asset matches every rendition and generation", () => {
    const re = matchAtlasRegex("ih7wq4zu4kmx529qty");

    assert.ok(re.test("/media/ih7wq4zu4kmx529qty/w320?g=1"));
    assert.ok(
        re.test("http://127.0.0.1:3001/media/ih7wq4zu4kmx529qty/w1280?g=4"),
    );
    assert.ok(re.test("https://ftbromania.ro/media/ih7wq4zu4kmx529qty/w640"));
    assert.ok(re.test("/media/ih7wq4zu4kmx529qty"));
});

test("an Atlas asset does not match a different or longer ID", () => {
    const re = matchAtlasRegex("abc123");

    assert.equal(re.test("/media/abc1234/w320?g=1"), false);
    assert.equal(re.test("/media/xyz789/w320?g=1"), false);
    assert.equal(re.test("/media/"), false);
});

test("an Atlas ID is regex-escaped", () => {
    const re = matchAtlasRegex("a.b+c");
    assert.ok(re.test("/media/a.b+c/w320?g=1"));
    assert.equal(re.test("/media/aXbXc/w320?g=1"), false);
});
