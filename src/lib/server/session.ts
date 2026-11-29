/**
 * Signed session cookie: payload, signing and cookie handling.
 *
 * Kept free of database access so it can be unit-tested and so the public
 * layout can read the display name without a query. Anything that grants
 * access must go through `resolveSession` in `auth.ts`, which re-reads the user
 * and checks `tokenVersion`.
 */

import type { Cookies } from "@sveltejs/kit";

export const COOKIE_NAME = "ftb_session";
export const SESSION_TTL = 7 * 24 * 60 * 60;

export type Role = "admin" | "editor";

export interface SessionUser {
    userId: number;
    username: string;
    displayName: string;
    role: Role;
    tokenVersion: number;
    exp: number;
}

const encoder = new TextEncoder();

export function authSecret(): string {
    const secret = process.env.AUTH_SECRET ?? process.env.REVALIDATE_TOKEN;
    if (!secret) {
        throw new Error(
            "AUTH_SECRET (sau REVALIDATE_TOKEN) nu este definit în .env",
        );
    }
    return secret;
}

function toBase64Url(bytes: Uint8Array): string {
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(
        /=+$/,
        "",
    );
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let index = 0; index < binary.length; index++) {
        bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
    return crypto.subtle.importKey(
        "raw",
        encoder.encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign", "verify"],
    );
}

export async function signSession(
    user: Omit<SessionUser, "exp">,
    options: { secret?: string; now?: number } = {},
): Promise<string> {
    const secret = options.secret ?? authSecret();
    const now = options.now ?? Date.now();
    const payload: SessionUser = {
        ...user,
        exp: Math.floor(now / 1000) + SESSION_TTL,
    };
    const data = toBase64Url(encoder.encode(JSON.stringify(payload)));
    const signature = await crypto.subtle.sign(
        "HMAC",
        await hmacKey(secret),
        encoder.encode(data),
    );
    return `${data}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function verifySession(
    token: string,
    options: { secret?: string; now?: number } = {},
): Promise<SessionUser | null> {
    const secret = options.secret ?? authSecret();
    const now = options.now ?? Date.now();
    const [data, signature] = token.split(".");
    if (!data || !signature) return null;

    try {
        const valid = await crypto.subtle.verify(
            "HMAC",
            await hmacKey(secret),
            fromBase64Url(signature),
            encoder.encode(data),
        );
        if (!valid) return null;

        const payload = JSON.parse(
            new TextDecoder().decode(fromBase64Url(data)),
        ) as SessionUser;

        if (
            !Number.isInteger(payload.userId) ||
            !Number.isInteger(payload.tokenVersion) ||
            typeof payload.exp !== "number" ||
            payload.exp < Math.floor(now / 1000)
        ) {
            return null;
        }
        if (payload.role !== "admin" && payload.role !== "editor") return null;

        return payload;
    } catch {
        return null;
    }
}

export function readSessionToken(cookies: Cookies): string | undefined {
    return cookies.get(COOKIE_NAME);
}

export function setSessionCookie(cookies: Cookies, token: string): void {
    cookies.set(COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: SESSION_TTL,
    });
}

export function clearSessionCookie(cookies: Cookies): void {
    cookies.delete(COOKIE_NAME, { path: "/" });
}
