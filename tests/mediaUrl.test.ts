import { test } from "node:test";
import assert from "node:assert/strict";
import {
    absoluteMediaUrl,
    stripLoopbackMediaOrigins,
    stripMediaOrigins,
} from "../src/lib/utils/mediaUrl.ts";

test("strips a loopback Atlas origin from stored URLs", () => {
    const origins = ["http://127.0.0.1:3001"];
    assert.equal(
        stripMediaOrigins(
            "http://127.0.0.1:3001/media/xujap5/w320?g=1",
            origins,
        ),
        "/media/xujap5/w320?g=1",
    );
    assert.equal(
        stripMediaOrigins(
            "http://127.0.0.1:3001/media/a/w320?g=1 320w, " +
                "http://127.0.0.1:3001/media/a/w720?g=1 720w",
            origins,
        ),
        "/media/a/w320?g=1 320w, /media/a/w720?g=1 720w",
    );
});

test("strips an origin with a trailing slash and keeps foreign hosts", () => {
    assert.equal(
        stripMediaOrigins("/media/a/w320", ["http://127.0.0.1:3001/"]),
        "/media/a/w320",
    );
    assert.equal(
        stripMediaOrigins(
            "vezi https://ftbromania.ro/media/a/w320 și http://127.0.0.1:3001/media/b/w400",
            ["http://127.0.0.1:3001"],
        ),
        "vezi https://ftbromania.ro/media/a/w320 și /media/b/w400",
    );
});

test("leaves strings without the origin untouched", () => {
    const text = "Fără imagini aici.";
    assert.equal(stripMediaOrigins(text, ["http://127.0.0.1:3001"]), text);
    assert.equal(
        stripMediaOrigins("/media/a/w320", ["http://127.0.0.1:3001"]),
        "/media/a/w320",
    );
});

test("absoluteMediaUrl makes only same-origin paths absolute", () => {
    assert.equal(
        absoluteMediaUrl("/media/a/w1280", "https://ftb.yerud.it"),
        "https://ftb.yerud.it/media/a/w1280",
    );
    assert.equal(
        absoluteMediaUrl("/media/a/w1280", "https://ftb.yerud.it/"),
        "https://ftb.yerud.it/media/a/w1280",
    );
    assert.equal(
        absoluteMediaUrl(
            "https://cdn.example.org/media/a/w1280",
            "https://ftb.yerud.it",
        ),
        "https://cdn.example.org/media/a/w1280",
    );
    assert.equal(absoluteMediaUrl(null, "https://ftb.yerud.it"), undefined);
    assert.equal(absoluteMediaUrl("", "https://ftb.yerud.it"), undefined);
});

test("a loopback origin never reaches stored media URLs", () => {
    const cases = [
        "http://127.0.0.1:3001/media/abc/w720?g=1",
        "http://localhost:3001/media/abc/w320",
        "http://[::1]:3001/media/abc/original",
    ];
    for (const value of cases) {
        assert.equal(
            stripLoopbackMediaOrigins(value),
            value.replace(
                /^https?:\/\/[^/]+/,
                "",
            ),
        );
    }
    // Already relative, or served from a real origin: untouched.
    assert.equal(
        stripLoopbackMediaOrigins("/media/abc/w320?g=1"),
        "/media/abc/w320?g=1",
    );
    assert.equal(
        stripLoopbackMediaOrigins("https://media.ftbromania.ro/media/abc/w320"),
        "https://media.ftbromania.ro/media/abc/w320",
    );
    // A loopback host outside `/media/` is not ours to rewrite.
    assert.equal(
        stripLoopbackMediaOrigins("http://127.0.0.1:3001/api/v1/images"),
        "http://127.0.0.1:3001/api/v1/images",
    );
});
