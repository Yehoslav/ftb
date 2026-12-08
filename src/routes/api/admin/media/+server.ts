import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireUser } from "$lib/server/auth";
import {
    getTrashRetentionDays,
    listMedia,
    type MediaSort,
    uploadMedia,
} from "$lib/server/media";
import { listTagFacets } from "$lib/server/mediaTags";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const DEFAULT_PAGE_SIZE = 24;
const MAX_PAGE_SIZE = 100;

export const GET: RequestHandler = async ({ cookies, url }) => {
    await requireUser(cookies);

    const typeParam = url.searchParams.get("type");
    const type = typeParam === "image" || typeParam === "document" ||
            typeParam === "video" || typeParam === "other"
        ? typeParam
        : undefined;

    const sortParam = url.searchParams.get("sort");
    const sort: MediaSort = sortParam === "oldest" || sortParam === "name" ||
            sortParam === "name-desc"
        ? sortParam
        : "newest";

    const pageParam = Number(url.searchParams.get("page") ?? "1");
    const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;

    const sizeParam = Number(
        url.searchParams.get("pageSize") ?? DEFAULT_PAGE_SIZE,
    );
    const pageSize = Number.isInteger(sizeParam) && sizeParam > 0
        ? Math.min(sizeParam, MAX_PAGE_SIZE)
        : DEFAULT_PAGE_SIZE;

    const query = url.searchParams.get("q")?.trim() ?? "";
    const tags = (url.searchParams.get("tags") ?? "")
        .split(",")
        .map((tag) => tag.trim().toLocaleLowerCase("ro"))
        .filter(Boolean)
        .slice(0, 10);

    const [result, trashRetentionDays, tagFacets] = await Promise.all([
        listMedia({
            type,
            query: query || undefined,
            tags: tags.length > 0 ? tags : undefined,
            sort,
            limit: pageSize,
            offset: (page - 1) * pageSize,
        }),
        getTrashRetentionDays(),
        listTagFacets(),
    ]);

    return json({
        items: result.items,
        total: result.total,
        page,
        pageSize,
        trashRetentionDays,
        tags: tagFacets,
    });
};

export const POST: RequestHandler = async ({ cookies, request }) => {
    const user = await requireUser(cookies);

    let form: FormData;
    try {
        form = await request.formData();
    } catch {
        error(400, "Formular invalid");
    }

    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
        error(400, "Fișier lipsă");
    }
    if (file.size > MAX_UPLOAD_BYTES) {
        error(413, "Fișierul depășește 25 MB");
    }

    const alt = typeof form.get("alt") === "string"
        ? String(form.get("alt"))
        : undefined;
    const title = typeof form.get("title") === "string"
        ? String(form.get("title"))
        : undefined;
    const context = typeof form.get("context") === "string"
        ? String(form.get("context"))
        : undefined;

    try {
        const row = await uploadMedia(file, user.username, {
            alt,
            title,
            context,
        });
        return json(row, { status: 201 });
    } catch (err) {
        console.error("media upload error:", err);
        const status = err && typeof err === "object" && "status" in err &&
                typeof err.status === "number"
            ? err.status
            : 500;
        error(status, err instanceof Error ? err.message : "Eroare la upload");
    }
};
