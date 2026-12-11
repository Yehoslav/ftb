export type Volatility = "timeless" | "volatile" | "critical";

export interface ResurseCategory {
    id: string;
    label: string;
}

export const resurseCategorii: ResurseCategory[] = [
    { id: "ghiduri", label: "Ghiduri" },
    { id: "admitere", label: "Admitere" },
    { id: "resurse-generale", label: "Resurse generale" },
];

export function getCategorieBySlug(slug: string): ResurseCategory | undefined {
    return resurseCategorii.find((c) => c.id === slug);
}
