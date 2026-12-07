import { test } from "node:test";
import assert from "node:assert/strict";
import {
    extractAtlasIds,
    matchAtlasRegex,
} from "../src/lib/server/mediaMatch.ts";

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

test("extractAtlasIds finds each referenced asset once", () => {
    const ids = extractAtlasIds(
        [
            "/media/abc123/w320?g=1 320w",
            "http://127.0.0.1:3001/media/def456/w1280?g=4 1280w",
            "/media/abc123/original",
        ].join(", "),
    );

    assert.deepEqual(ids, ["abc123", "def456"]);
});

test("extractAtlasIds ignores unrelated or malformed paths", () => {
    assert.deepEqual(
        extractAtlasIds("nothing here /media/ /images/abc123/w320"),
        [],
    );
    assert.deepEqual(extractAtlasIds(""), []);
});
