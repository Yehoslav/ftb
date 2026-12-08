export interface Eveniment {
    slug: string;
    title: string;
    date: string;
    dateEnd?: string;
    location: string;
    description: string;
    image?: string;
    imageWidth?: number;
    imageHeight?: number;
    duration?: string;
    financedBy?: { label: string; url: string };
    activities: string[];
    stats: Array<{ label: string; value: string }>;
    gallery: string[];
    galleryDimensions?: Array<
        { width: number; height: number } | null
    >;
    email: string;
    phone: string;
    registrationUrl?: string;
}

export function esteTrecut(e: Eveniment, azi: Date = new Date()): boolean {
    return new Date(e.dateEnd ?? e.date).getTime() < azi.getTime();
}

export function sorteazaEvenimente(lista: Eveniment[]): Eveniment[] {
    return [...lista].sort((a, b) =>
        new Date(a.date).getTime() - new Date(b.date).getTime()
    );
}
