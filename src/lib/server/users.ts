/**
 * Admin-side account management.
 *
 * The rule that matters: there must always be at least one admin who can log
 * in. Demoting, deleting or password-removing the last one is refused, so a
 * bad edit cannot lock everyone out.
 */

import { and, asc, count, eq, isNotNull, ne } from "drizzle-orm";
import { db, schema } from "./db";
import { hashPassword } from "./password";

export interface UserSummary {
    id: number;
    username: string;
    displayName: string;
    email: string | null;
    role: "admin" | "editor";
    hasPassword: boolean;
    lastLogin: Date | null;
    createdAt: Date;
}

export type UserResult =
    | { ok: true; id: number }
    | { ok: false; error: string };

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const PASSWORD_MIN = 12;

export function validateUsername(value: string): string | null {
    const username = value.trim().toLowerCase();
    if (!USERNAME_PATTERN.test(username)) {
        return "Utilizatorul trebuie să aibă 3–32 de caractere: litere mici, cifre, punct, liniuță sau underscore.";
    }
    return null;
}

export function validatePassword(value: string): string | null {
    if (value.length < PASSWORD_MIN) {
        return `Parola trebuie să aibă cel puțin ${PASSWORD_MIN} caractere.`;
    }
    return null;
}

async function otherLoginCapableAdmins(excludeId: number): Promise<number> {
    const [row] = await db
        .select({ value: count() })
        .from(schema.users)
        .where(
            and(
                eq(schema.users.role, "admin"),
                isNotNull(schema.users.passwordHash),
                ne(schema.users.id, excludeId),
            ),
        );
    return Number(row?.value ?? 0);
}

export async function listUsers(): Promise<UserSummary[]> {
    const rows = await db
        .select({
            id: schema.users.id,
            username: schema.users.username,
            displayName: schema.users.displayName,
            email: schema.users.email,
            role: schema.users.role,
            passwordHash: schema.users.passwordHash,
            lastLogin: schema.users.lastLogin,
            createdAt: schema.users.createdAt,
        })
        .from(schema.users)
        .orderBy(asc(schema.users.username));

    return rows.map((row) => ({
        id: row.id,
        username: row.username,
        displayName: row.displayName,
        email: row.email,
        role: row.role,
        hasPassword: Boolean(row.passwordHash),
        lastLogin: row.lastLogin,
        createdAt: row.createdAt,
    }));
}

export interface CreateUserInput {
    username: string;
    displayName: string;
    email?: string | null;
    role: "admin" | "editor";
    password: string;
}

export async function createUser(input: CreateUserInput): Promise<UserResult> {
    const username = input.username.trim().toLowerCase();
    const usernameError = validateUsername(username);
    if (usernameError) return { ok: false, error: usernameError };
    const passwordError = validatePassword(input.password);
    if (passwordError) return { ok: false, error: passwordError };

    const existing = await db
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.username, username));
    if (existing.length > 0) {
        return { ok: false, error: "Există deja un utilizator cu acest nume." };
    }

    const passwordHash = await hashPassword(input.password);
    const [row] = await db
        .insert(schema.users)
        .values({
            username,
            displayName: input.displayName.trim() || username,
            email: input.email?.trim() || null,
            role: input.role,
            passwordHash,
        })
        .returning({ id: schema.users.id });

    return { ok: true, id: row.id };
}

export interface UpdateUserInput {
    id: number;
    displayName: string;
    email?: string | null;
    role: "admin" | "editor";
}

export async function updateUser(input: UpdateUserInput): Promise<UserResult> {
    const [user] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, input.id));
    if (!user) return { ok: false, error: "Utilizatorul nu există." };

    const wasLoginCapableAdmin = user.role === "admin" &&
        Boolean(user.passwordHash);
    if (
        wasLoginCapableAdmin && input.role !== "admin" &&
        (await otherLoginCapableAdmins(input.id)) === 0
    ) {
        return {
            ok: false,
            error:
                "Nu poți retrograda ultimul administrator care se poate autentifica.",
        };
    }

    await db
        .update(schema.users)
        .set({
            displayName: input.displayName.trim() || user.username,
            email: input.email?.trim() || null,
            role: input.role,
            updatedAt: new Date(),
        })
        .where(eq(schema.users.id, input.id));

    return { ok: true, id: input.id };
}

export async function resetUserPassword(
    id: number,
    password: string,
): Promise<UserResult> {
    const passwordError = validatePassword(password);
    if (passwordError) return { ok: false, error: passwordError };

    const [user] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, id));
    if (!user) return { ok: false, error: "Utilizatorul nu există." };

    const passwordHash = await hashPassword(password);
    await db
        .update(schema.users)
        .set({
            passwordHash,
            tokenVersion: user.tokenVersion + 1,
            updatedAt: new Date(),
        })
        .where(eq(schema.users.id, id));

    return { ok: true, id };
}

export async function deleteUser(id: number): Promise<UserResult> {
    const [user] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, id));
    if (!user) return { ok: false, error: "Utilizatorul nu există." };

    if (
        user.role === "admin" && user.passwordHash &&
        (await otherLoginCapableAdmins(id)) === 0
    ) {
        return {
            ok: false,
            error:
                "Nu poți șterge ultimul administrator care se poate autentifica.",
        };
    }

    await db.delete(schema.users).where(eq(schema.users.id, id));
    return { ok: true, id };
}
