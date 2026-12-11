export interface FunctieEchipa {
    functie: string;
    categorie: "birou" | "extinsa";
}

export interface MembruEchipa {
    nume: string;
    functii: FunctieEchipa[];
    foto?: string;
    fotoWidth?: number;
    fotoHeight?: number;
    /** Informații suplimentare, opționale. */
    descriere?: string;
    oras?: string;
    email?: string;
    socials?: { label: string; url: string }[];
}

export function areFunctieIn(
    membru: MembruEchipa,
    categorie: FunctieEchipa["categorie"],
): boolean {
    return membru.functii.some((f) => f.categorie === categorie);
}

export function functiiDin(
    membru: MembruEchipa,
    categorie?: FunctieEchipa["categorie"],
): string[] {
    const functii = categorie
        ? membru.functii.filter((f) => f.categorie === categorie)
        : membru.functii;
    return functii.map((f) => f.functie);
}

export function listaFunctii(
    membru: MembruEchipa,
    categorie?: FunctieEchipa["categorie"],
): string {
    return functiiDin(membru, categorie).join(" · ");
}

export const echipaFallback: MembruEchipa[] = [
    {
        nume: "Paula Bodlev",
        functii: [{ functie: "Președinte", categorie: "birou" }],
    },
    {
        nume: "Laura Șoimu",
        functii: [{ functie: "Secretar General", categorie: "birou" }],
    },
    {
        nume: "Daniela Leu",
        functii: [
            { functie: "Vicepreședinte", categorie: "birou" },
            { functie: "Coordonator campanie AdmiteRO", categorie: "extinsa" },
        ],
    },
    {
        nume: "Valeria Moiseenco",
        functii: [
            { functie: "Vicepreședinte", categorie: "birou" },
            { functie: "Coordonator imagine", categorie: "extinsa" },
        ],
    },
    {
        nume: "Daniel Caraion",
        functii: [{ functie: "Vicepreședinte", categorie: "birou" }],
    },
    {
        nume: "Daniel Panicu",
        functii: [{ functie: "Fotograf", categorie: "extinsa" }],
    },
    {
        nume: "Victor Vlas",
        functii: [{ functie: "Graphic Designer", categorie: "extinsa" }],
    },
];
