/**
 * In-memory login throttle.
 *
 * Per process only: a restart clears the counters, and a second instance would
 * have its own. That matches the single-instance deployment; revisit if the app
 * is scaled out.
 */

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 60 * 1000;
const MAX_ENTRIES = 5_000;

interface Entry {
    failures: number;
    blockedUntil: number;
    lastFailure: number;
}

const entries = new Map<string, Entry>();

function prune(now: number): void {
    for (const [key, entry] of entries) {
        if (entry.blockedUntil <= now && now - entry.lastFailure > WINDOW_MS) {
            entries.delete(key);
        }
    }
    if (entries.size <= MAX_ENTRIES) return;
    for (const key of entries.keys()) {
        entries.delete(key);
        if (entries.size <= MAX_ENTRIES) break;
    }
}

export interface ThrottleStatus {
    blocked: boolean;
    retryAfter: number;
}

export function checkLoginThrottle(
    key: string,
    now: number = Date.now(),
): ThrottleStatus {
    prune(now);
    const entry = entries.get(key);
    if (!entry) return { blocked: false, retryAfter: 0 };
    if (entry.blockedUntil > now) {
        return {
            blocked: true,
            retryAfter: Math.ceil((entry.blockedUntil - now) / 1000),
        };
    }
    return { blocked: false, retryAfter: 0 };
}

export function recordLoginFailure(
    key: string,
    now: number = Date.now(),
): void {
    const entry = entries.get(key) ?? {
        failures: 0,
        blockedUntil: 0,
        lastFailure: 0,
    };
    if (now - entry.lastFailure > WINDOW_MS) entry.failures = 0;
    entry.failures += 1;
    entry.lastFailure = now;
    if (entry.failures >= MAX_FAILURES) {
        entry.blockedUntil = now + BLOCK_MS;
        entry.failures = 0;
    }
    entries.set(key, entry);
}

export function clearLoginFailures(key: string): void {
    entries.delete(key);
}
