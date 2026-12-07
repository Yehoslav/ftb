import { test } from "node:test";
import assert from "node:assert/strict";
import { mediaUsageHref } from "../src/lib/server/mediaUsageLinks.ts";

test("a page usage points at the guide route", () => {
    assert.equal(
        mediaUsageHref("page", "viziteaza-romania"),
        "/ghiduri/viziteaza-romania",
    );
});

test("posts and events keep their own sections", () => {
    assert.equal(mediaUsageHref("post", "stiri"), "/noutati/stiri");
    assert.equal(mediaUsageHref("event", "tabara"), "/evenimente/tabara");
});

test("team, people, and member organisations point at their pages", () => {
    assert.equal(mediaUsageHref("team", ""), "/echipa");
    assert.equal(mediaUsageHref("person", "cineva"), "/echipa");
    assert.equal(mediaUsageHref("member", ""), "/organizatii-membre");
});
