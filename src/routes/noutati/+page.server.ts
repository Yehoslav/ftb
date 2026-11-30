import type { PageServerLoad } from "./$types";
import {
    getPostFilterOptions,
    getPublishedPosts,
} from "$lib/server/queries/posts";

const INITIAL_POSTS = 6;

export const load: PageServerLoad = async () => {
    const [data, filterOptions] = await Promise.all([
        getPublishedPosts(INITIAL_POSTS),
        getPostFilterOptions(),
    ]);

    return {
        posts: data.nodes,
        total: data.total,
        pageInfo: data.pageInfo,
        filterOptions,
        seo: {
            title: "Noutăți",
            description:
                "Ultimele articole și anunțuri de la Federația Tinerilor Basarabeni.",
        },
    };
};
