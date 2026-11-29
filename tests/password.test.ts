import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../src/lib/server/password.ts";

const PASSWORD = "correct horse battery staple";

test("hash is self-describing", async () => {
    const hash = await hashPassword(PASSWORD);
    assert.match(
        hash,
        /^pbkdf2-sha256\$600000\$[A-Za-z0-9_-]{20,}\$[A-Za-z0-9_-]{40,}$/,
    );
});

test("only the right password verifies", async () => {
    const hash = await hashPassword(PASSWORD);
    assert.equal(await verifyPassword(PASSWORD, hash), true);
    assert.equal(
        await verifyPassword("correct horse battery stapl", hash),
        false,
    );
    assert.equal(await verifyPassword("", hash), false);
});

test("each hash uses a fresh salt", async () => {
    const [first, second] = await Promise.all([
        hashPassword(PASSWORD),
        hashPassword(PASSWORD),
    ]);
    assert.notEqual(first, second);
    assert.equal(await verifyPassword(PASSWORD, second), true);
});

test("malformed or absent hashes never match", async () => {
    const stored = [
        "",
        "nope",
        "pbkdf2-sha256$1$c2FsdA$aGFzaA",
        "pbkdf2-sha256$600000$not-base64!$aGFzaA",
        "sha256$600000$c2FsdA$aGFzaA",
        null,
        undefined,
    ];
    for (const value of stored) {
        assert.equal(await verifyPassword(PASSWORD, value), false);
    }
});
