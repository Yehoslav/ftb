import { test } from "node:test";
import assert from "node:assert/strict";
import { signSession, verifySession } from "../src/lib/server/session.ts";

const SECRET = "test-secret";
const NOW = 1_700_000_000_000;

const USER = {
    userId: 7,
    username: "owner",
    displayName: "Owner",
    role: "admin" as const,
    tokenVersion: 3,
};

test("a signed session round-trips", async () => {
    const token = await signSession(USER, { secret: SECRET, now: NOW });
    const payload = await verifySession(token, { secret: SECRET, now: NOW });

    assert.ok(payload);
    assert.equal(payload.userId, 7);
    assert.equal(payload.username, "owner");
    assert.equal(payload.role, "admin");
    assert.equal(payload.tokenVersion, 3);
});

test("a tampered payload is rejected", async () => {
    const token = await signSession(USER, { secret: SECRET, now: NOW });
    const [data, signature] = token.split(".");

    const padded = data.replace(/-/g, "+").replace(/_/g, "/") +
        "=".repeat((4 - (data.length % 4)) % 4);
    const payload = JSON.parse(
        new TextDecoder().decode(
            Uint8Array.from(atob(padded), (char) => char.charCodeAt(0)),
        ),
    );
    payload.userId = 1;
    const forged = btoa(JSON.stringify(payload))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");

    assert.equal(
        await verifySession(`${forged}.${signature}`, {
            secret: SECRET,
            now: NOW,
        }),
        null,
    );
});

test("a token signed with another secret is rejected", async () => {
    const token = await signSession(USER, { secret: SECRET, now: NOW });
    assert.equal(
        await verifySession(token, { secret: "other-secret", now: NOW }),
        null,
    );
});

test("expired tokens are rejected", async () => {
    const token = await signSession(USER, { secret: SECRET, now: NOW });
    const eightDaysLater = NOW + 8 * 24 * 60 * 60 * 1000;
    assert.equal(
        await verifySession(token, { secret: SECRET, now: eightDaysLater }),
        null,
    );
});
