import type { PageServerLoad } from "./$types";
import { getPublishedPosts } from "$lib/server/queries/posts";

const INITIAL_POSTS = 6;

export const load: PageServerLoad = async () => {
    const data = await getPublishedPosts(INITIAL_POSTS);

    return {
        posts: data.nodes,
        total: data.total,
        pageInfo: data.pageInfo,
        seo: {
            title: "Noutăți",
            description:
                "Ultimele articole și anunțuri de la Federația Tinerilor Basarabeni.",
        },
    };
};
