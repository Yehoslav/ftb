/**
 * Password hashing for local CMS accounts.
 *
 * PBKDF2-HMAC-SHA256 through WebCrypto: available in both Deno and Node
 * without a native dependency, and fast enough at the configured cost. Each
 * password gets its own salt; the stored value is a self-describing string so
 * the iteration count can be raised later without a schema change.
 */

const FORMAT = "pbkdf2-sha256";
const ITERATIONS = 600_000;
const SALT_BYTES = 16;
const KEY_BITS = 256;

/** Reject absurd iteration counts from a tampered/legacy row. */
const MIN_ITERATIONS = 100_000;
const MAX_ITERATIONS = 10_000_000;

const encoder = new TextEncoder();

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
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) {
        bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
}

async function derive(
    password: string,
    salt: Uint8Array<ArrayBuffer>,
    iterations: number,
): Promise<Uint8Array> {
    const key = await crypto.subtle.importKey(
        "raw",
        encoder.encode(password),
        "PBKDF2",
        false,
        ["deriveBits"],
    );
    const bits = await crypto.subtle.deriveBits(
        { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
        key,
        KEY_BITS,
    );
    return new Uint8Array(bits);
}

function timingSafeEqual(left: Uint8Array, right: Uint8Array): boolean {
    if (left.length !== right.length) return false;
    let diff = 0;
    for (let index = 0; index < left.length; index++) {
        diff |= left[index] ^ right[index];
    }
    return diff === 0;
}

interface ParsedHash {
    iterations: number;
    salt: Uint8Array<ArrayBuffer>;
    hash: Uint8Array;
}

function parseHash(stored: string | null | undefined): ParsedHash | null {
    if (!stored) return null;
    const parts = stored.split("$");
    if (parts.length !== 4) return null;
    const [format, rawIterations, rawSalt, rawHash] = parts;
    if (format !== FORMAT) return null;

    const iterations = Number(rawIterations);
    if (
        !Number.isInteger(iterations) || iterations < MIN_ITERATIONS ||
        iterations > MAX_ITERATIONS
    ) {
        return null;
    }

    try {
        const salt = fromBase64Url(rawSalt);
        const hash = fromBase64Url(rawHash);
        if (salt.length < 8 || hash.length < 16) return null;
        return { iterations, salt, hash };
    } catch {
        return null;
    }
}

/** Hashes a password into `pbkdf2-sha256$<iterations>$<salt>$<hash>`. */
export async function hashPassword(password: string): Promise<string> {
    const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    const hash = await derive(password, salt, ITERATIONS);
    return `${FORMAT}$${ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(hash)}`;
}

/** Verifies a password against a stored hash. Malformed hashes never match. */
export async function verifyPassword(
    password: string,
    stored: string | null | undefined,
): Promise<boolean> {
    const parsed = parseHash(stored);
    if (!parsed) return false;
    const hash = await derive(password, parsed.salt, parsed.iterations);
    return timingSafeEqual(hash, parsed.hash);
}

/**
 * Spends the same work as a real verification for an unknown username, so the
 * response time does not reveal whether an account exists.
 */
export async function burnPasswordCheck(password: string): Promise<void> {
    const salt = new Uint8Array(SALT_BYTES);
    await derive(password, salt, ITERATIONS);
}
