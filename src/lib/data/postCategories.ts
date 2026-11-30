export interface PostCategory {
    id: string;
    label: string;
}

/**
 * Editorial categories for news posts.
 *
 * Keep this list small. A category earns its place only when several posts
 * share the same theme; one-off items belong in `actualitati`.
 */
export const postCategories: PostCategory[] = [
    { id: "comunitate", label: "Comunitate" },
    { id: "educatie", label: "Educație" },
    { id: "reprezentare", label: "Reprezentare" },
    { id: "organizatie", label: "Organizație" },
    { id: "oportunitati", label: "Oportunități" },
    { id: "actualitati", label: "Actualități" },
];

export function getPostCategoryLabel(id: string): string {
    return postCategories.find((category) => category.id === id)?.label ?? id;
}
