/**
 * In-memory stash for unsaved-content previews (WordPress-style "preview"
 * flow): the admin UI POSTs the current form state, gets back a one-time-use
 * token, and the public article route renders the stashed content when the
 * requester has a valid admin session. Entries expire quickly.
 */

interface PreviewEntry {
    data: Record<string, unknown>;
    expires: number;
}

const TTL_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 50;

const store = new Map<string, PreviewEntry>();

function prune(): void {
    const now = Date.now();
    for (const [token, entry] of store) {
        if (entry.expires <= now) store.delete(token);
    }
}

export function stashPreview(data: Record<string, unknown>): string {
    prune();
    if (store.size >= MAX_ENTRIES) {
        const oldest = store.keys().next().value;
        if (oldest !== undefined) store.delete(oldest);
    }
    const token = crypto.randomUUID();
    store.set(token, { data, expires: Date.now() + TTL_MS });
    return token;
}

export function readPreview(token: string): Record<string, unknown> | null {
    const entry = store.get(token);
    if (!entry) return null;
    if (entry.expires <= Date.now()) {
        store.delete(token);
        return null;
    }
    return entry.data;
}
