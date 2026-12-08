import { test } from "node:test";
import assert from "node:assert/strict";
import {
    normalizeUserTag,
    normalizeUserTags,
    systemTagForContext,
} from "../src/lib/server/mediaTagRules.ts";

test("known upload contexts keep their system tag", () => {
    assert.equal(systemTagForContext("profil"), "profil");
    assert.equal(systemTagForContext("logo"), "logo");
    assert.equal(systemTagForContext("articol"), "articol");
});

test("missing or unknown contexts fall back to biblioteca", () => {
    assert.equal(systemTagForContext(), "biblioteca");
    assert.equal(systemTagForContext(null), "biblioteca");
    assert.equal(systemTagForContext("unknown"), "biblioteca");
});

test("user tags are normalized", () => {
    assert.equal(normalizeUserTag("  Știri  "), "știri");
    assert.equal(normalizeUserTag("Echipă 2026"), "echipă-2026");
    assert.equal(normalizeUserTag("a".repeat(33)), null);
    assert.equal(normalizeUserTag("bad tag!"), null);
    assert.equal(normalizeUserTag(""), null);
});

test("system tags cannot be user tags", () => {
    assert.equal(normalizeUserTag("logo"), null);
    assert.equal(normalizeUserTag("articol"), null);
});

test("user tags are deduplicated and capped", () => {
    const tags = normalizeUserTags([
        "Portret",
        "portret",
        "Test",
        "",
        "bad!",
    ]);
    assert.deepEqual(tags, ["portret", "test"]);

    const many = Array.from({ length: 15 }, (_, index) => `tag-${index}`);
    assert.equal(normalizeUserTags(many).length, 10);
});
