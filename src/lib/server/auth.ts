/**
 * Local CMS authentication.
 *
 * Accounts, passwords and sessions are owned by this app; no external CMS is
 * longer consulted. The first admin ("owner") is created either through
 * `/setup` (only while no login-capable admin exists) or with
 * `deno task user:create-owner`, which is the recommended path on a public
 * server because it does not require exposing `/setup` through the proxy.
 */

import { type Cookies, error } from "@sveltejs/kit";
import { and, count, eq, isNotNull } from "drizzle-orm";
import { db, getClient, schema } from "./db";
import { burnPasswordCheck, hashPassword, verifyPassword } from "./password";
import {
    checkLoginThrottle,
    clearLoginFailures,
    recordLoginFailure,
} from "./loginThrottle";
import {
    clearSessionCookie,
    readSessionToken,
    type Role,
    SESSION_TTL,
    type SessionUser,
    setSessionCookie,
    signSession,
    verifySession,
} from "./session";

export type { Role, SessionUser } from "./session";

type UserRow = typeof schema.users.$inferSelect;

export async function getUserById(id: number): Promise<UserRow | null> {
    const [row] = await db.select().from(schema.users).where(
        eq(schema.users.id, id),
    );
    return row ?? null;
}

/** Avatar of the person linked to an admin account, if any. */
export async function getUserAvatar(userId: number): Promise<string | null> {
    const [row] = await db.select({ foto: schema.people.foto })
        .from(schema.users)
        .innerJoin(schema.people, eq(schema.users.personId, schema.people.id))
        .where(eq(schema.users.id, userId));
    return row?.foto?.trim() || null;
}

export async function getUserByUsername(
    username: string,
): Promise<UserRow | null> {
    const [row] = await db.select().from(schema.users).where(
        eq(schema.users.username, username),
    );
    return row ?? null;
}

/** True once an admin who can actually log in exists. */
export async function hasLoginCapableAdmin(): Promise<boolean> {
    const [row] = await db
        .select({ value: count() })
        .from(schema.users)
        .where(
            and(
                eq(schema.users.role, "admin"),
                isNotNull(schema.users.passwordHash),
            ),
        );
    return Number(row?.value ?? 0) > 0;
}

function sessionPayload(user: UserRow) {
    return {
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
        tokenVersion: user.tokenVersion,
    };
}

/** Issues the signed cookie for an already-authenticated user. */
export async function startSession(
    cookies: Cookies,
    user: UserRow,
): Promise<void> {
    setSessionCookie(cookies, await signSession(sessionPayload(user)));
}

/**
 * Stateless read of the cookie. Display-only: it does not check that the
 * account still exists, so never use it to grant access.
 */
export async function getSessionUser(
    cookies: Cookies,
): Promise<SessionUser | null> {
    const token = readSessionToken(cookies);
    if (!token) return null;
    return verifySession(token);
}

/**
 * Access-checking read: verifies the signature, then re-reads the account and
 * compares `tokenVersion`, so a password reset, demotion or deletion revokes
 * issued cookies even though the cookie itself is stateless.
 */
export async function resolveSession(
    cookies: Cookies,
): Promise<SessionUser | null> {
    const payload = await getSessionUser(cookies);
    if (!payload) return null;

    const user = await getUserById(payload.userId);
    if (!user || !user.passwordHash) return null;
    if (user.tokenVersion !== payload.tokenVersion) return null;

    return {
        userId: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
        tokenVersion: user.tokenVersion,
        exp: payload.exp,
    };
}

export async function requireUser(cookies: Cookies): Promise<SessionUser> {
    const user = await resolveSession(cookies);
    if (!user) error(401, "Autentificare necesară");
    return user;
}

export async function requireAdmin(cookies: Cookies): Promise<SessionUser> {
    const user = await requireUser(cookies);
    if (user.role !== "admin") {
        error(403, "Acces permis doar administratorilor");
    }
    return user;
}

export function logout(cookies: Cookies): void {
    clearSessionCookie(cookies);
}

export type LoginResult =
    | { ok: true; user: SessionUser }
    | { ok: false; reason: "invalid" | "throttled"; retryAfter?: number };

export async function login(
    cookies: Cookies,
    input: { username: string; password: string; clientKey: string },
): Promise<LoginResult> {
    const throttleKey =
        `${input.username.trim().toLowerCase()}|${input.clientKey}`;

    const gate = checkLoginThrottle(throttleKey);
    if (gate.blocked) {
        return {
            ok: false,
            reason: "throttled",
            retryAfter: gate.retryAfter,
        };
    }

    const user = await getUserByUsername(input.username.trim().toLowerCase());
    const valid = user?.passwordHash
        ? await verifyPassword(input.password, user.passwordHash)
        : (await burnPasswordCheck(input.password), false);

    if (!user || !valid) {
        recordLoginFailure(throttleKey);
        return { ok: false, reason: "invalid" };
    }

    clearLoginFailures(throttleKey);

    await db
        .update(schema.users)
        .set({ lastLogin: new Date(), updatedAt: new Date() })
        .where(eq(schema.users.id, user.id));

    await startSession(cookies, user);

    return {
        ok: true,
        user: {
            userId: user.id,
            username: user.username,
            displayName: user.displayName,
            role: user.role,
            tokenVersion: user.tokenVersion,
            exp: Math.floor(Date.now() / 1000) + SESSION_TTL,
        },
    };
}

export interface OwnerInput {
    username: string;
    displayName: string;
    email?: string | null;
    password: string;
    force?: boolean;
}

export type OwnerResult =
    | { ok: true; user: UserRow }
    | { ok: false; reason: "exists" | "username-taken" };

/**
 * Creates the first admin. Without `force`, the write is guarded in SQL by the
 * absence of a login-capable admin, so two concurrent bootstrap requests can
 * only produce one owner. An existing passwordless account with the same
 * username (a legacy account row) is claimed rather than duplicated.
 */
export async function createOwner(input: OwnerInput): Promise<OwnerResult> {
    const displayName = input.displayName.trim() || input.username.trim();
    const email = input.email?.trim() || null;
    const username = input.username.trim();
    const passwordHash = await hashPassword(input.password);
    const now = Math.floor(Date.now() / 1000);

    if (input.force) {
        const existing = await getUserByUsername(username);
        if (existing) {
            await db
                .update(schema.users)
                .set({
                    passwordHash,
                    displayName,
                    email,
                    role: "admin",
                    tokenVersion: existing.tokenVersion + 1,
                    updatedAt: new Date(),
                })
                .where(eq(schema.users.id, existing.id));
        } else {
            await db.insert(schema.users).values({
                username,
                displayName,
                email,
                role: "admin",
                passwordHash,
            });
        }
        const user = await getUserByUsername(username);
        return { ok: true, user: user! };
    }

    const client = getClient();

    const claimed = await client.execute({
        sql: `UPDATE users
                 SET password_hash = ?, display_name = ?, email = ?,
                     role = 'admin', token_version = 0, updated_at = ?
               WHERE username = ?
                 AND password_hash IS NULL
                 AND NOT EXISTS (
                     SELECT 1 FROM users
                      WHERE role = 'admin' AND password_hash IS NOT NULL
                 )`,
        args: [passwordHash, displayName, email, now, username],
    });
    if (claimed.rowsAffected === 1) {
        const user = await getUserByUsername(username);
        return { ok: true, user: user! };
    }

    try {
        const inserted = await client.execute({
            sql: `INSERT INTO users
                    (username, display_name, email, role, password_hash,
                     token_version, created_at, updated_at)
                  SELECT ?, ?, ?, 'admin', ?, 0, ?, ?
                   WHERE NOT EXISTS (
                       SELECT 1 FROM users
                        WHERE role = 'admin' AND password_hash IS NOT NULL
                   )`,
            args: [username, displayName, email, passwordHash, now, now],
        });
        if (inserted.rowsAffected === 1) {
            const user = await getUserByUsername(username);
            return { ok: true, user: user! };
        }
    } catch (cause) {
        // A unique-username violation means the row exists with a password
        // already; anything else is a real database failure.
        const message = cause instanceof Error ? cause.message : String(cause);
        if (/unique|constraint/i.test(message)) {
            return { ok: false, reason: "username-taken" };
        }
        throw cause;
    }

    return { ok: false, reason: "exists" };
}

export type ChangePasswordResult =
    | { ok: true }
    | { ok: false; reason: "wrong-password" };

export async function changePassword(
    cookies: Cookies,
    input: { current: string; next: string },
): Promise<ChangePasswordResult> {
    const session = await requireUser(cookies);
    const user = await getUserById(session.userId);
    if (!user?.passwordHash) error(401, "Autentificare necesară");

    if (!(await verifyPassword(input.current, user.passwordHash))) {
        return { ok: false, reason: "wrong-password" };
    }

    const passwordHash = await hashPassword(input.next);
    const [updated] = await db
        .update(schema.users)
        .set({
            passwordHash,
            tokenVersion: user.tokenVersion + 1,
            updatedAt: new Date(),
        })
        .where(eq(schema.users.id, user.id))
        .returning();

    // Keep this device signed in with the new token version; every other
    // cookie for this account is now invalid.
    await startSession(cookies, updated);
    return { ok: true };
}

export { hashPassword, verifyPassword };
