import { json } from "@sveltejs/kit";
import {
    decodeCursor,
    getPublishedPosts,
    type PostFilters,
} from "$lib/server/queries/posts";

const POSTS_PER_PAGE = 12;

export async function GET({ url }) {
    const after = url.searchParams.get("after");
    const offset = decodeCursor(after) ?? 0;
    const filters: PostFilters = {};

    const category = url.searchParams.get("category");
    if (category && category.length <= 120) {
        filters.category = category;
    }

    const tag = url.searchParams.get("tag");
    if (tag && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tag) && tag.length <= 80) {
        filters.tag = tag;
    }

    const period = url.searchParams.get("period");
    if (period && /^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
        filters.period = period;
    }

    const year = url.searchParams.get("year");
    if (year && /^(19|20)\d{2}$/.test(year)) {
        filters.year = year;
    }

    const search = url.searchParams.get("search")?.trim().slice(0, 100);
    if (search) filters.search = search;

    const data = await getPublishedPosts(POSTS_PER_PAGE, offset, filters);

    return json({
        posts: data.nodes,
        total: data.total,
        pageInfo: data.pageInfo,
    });
}
