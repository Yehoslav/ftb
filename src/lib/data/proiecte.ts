export interface ProiectHub {
    slug: string;
    titlu: string;
    categorie: "anuale" | "singulare";
    descriere: string;
    imagine?: string;
    culoare: string;
    domenii: string[];
    website?: string;
    proiectParinteSlug?: string;
}

export interface ProiectStatistic {
    label: string;
    value: string;
}

export interface ProiectMaterial {
    label: string;
    url: string;
}

export interface ProiectEditie {
    slug: string;
    titlu: string;
    an: number;
    proiectSlug: string;
    perioada: string;
    descriere: string;
    finantator?: string;
    activitati: string[];
    beneficiari?: string;
    voluntari?: string;
    parteneri?: string;
    imagine?: string;
    galerie: string[];
    statistici: ProiectStatistic[];
    materiale: ProiectMaterial[];
    stare: "planificat" | "in-desfasurare" | "finalizat";
    registrationUrl?: string;
}

const stareEticheta: Record<ProiectEditie["stare"], string> = {
    planificat: "Planificat",
    "in-desfasurare": "În desfășurare",
    finalizat: "Finalizat",
};

export function etichetaStare(stare: ProiectEditie["stare"]): string {
    return stareEticheta[stare];
}
