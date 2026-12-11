import { z } from "zod";

const statusEnum = z.enum(["draft", "published"]);
const slugSchema = z
    .string()
    .min(1)
    .max(120)
    .regex(
        /^[a-z0-9]+(-[a-z0-9]+)*$/,
        "Slug-ul poate conține doar litere mici, cifre și cratime",
    );

// Media URLs are stored site-relative (/media/...) but may also be absolute.
const mediaUrlSchema = z
    .string()
    .min(1)
    .refine(
        (v) => v.startsWith("/") || /^https?:\/\//.test(v),
        "URL invalid",
    );

export const postCreateSchema = z.object({
    slug: slugSchema.optional(),
    title: z.string().min(1).max(300),
    content: z.string().default(""),
    excerpt: z.string().default(""),
    status: statusEnum.default("draft"),
    category: z.string().default("actualitati"),
    tags: z.array(z.string().min(1).max(80)).max(3).default([]),
    authorId: z.string().nullish(),
    authorPersonId: z.number().int().nullish(),
    featuredImageUrl: mediaUrlSchema.nullish(),
    featuredImageAlt: z.string().nullish(),
    date: z.coerce.date().optional(),
});

export const postUpdateSchema = postCreateSchema.partial().extend({
    featuredImageSrcset: z.string().nullish(),
    featuredImageSizes: z.string().nullish(),
    featuredImageWidth: z.number().int().nullish(),
    featuredImageHeight: z.number().int().nullish(),
});

export const pageCreateSchema = z.object({
    slug: slugSchema.optional(),
    title: z.string().min(1).max(300),
    content: z.string().default(""),
    description: z.string().default(""),
    image: mediaUrlSchema.nullish(),
    categorie: z.string().nullish(),
    volatility: z.enum(["timeless", "volatile", "critical"]).nullish(),
    menuOrder: z.number().int().default(0),
    status: statusEnum.default("published"),
    modified: z.coerce.date().nullish(),
});

export const pageUpdateSchema = pageCreateSchema.partial();

export const eventCreateSchema = z.object({
    slug: slugSchema.optional(),
    title: z.string().min(1).max(300),
    date: z.string().min(4).max(10),
    dateEnd: z.string().min(4).max(10).nullish(),
    location: z.string().default(""),
    description: z.string().default(""),
    content: z.string().nullish(),
    image: mediaUrlSchema.nullish(),
    duration: z.string().nullish(),
    financedByLabel: z.string().nullish(),
    financedByUrl: z.string().url().nullish(),
    activities: z.array(z.string()).default([]),
    stats: z.array(z.object({ label: z.string(), value: z.string() })).default(
        [],
    ),
    gallery: z.array(mediaUrlSchema).default([]),
    email: z.string().default(""),
    phone: z.string().default(""),
    registrationUrl: z.string().url().nullish(),
    status: statusEnum.default("published"),
});

export const eventUpdateSchema = eventCreateSchema.partial();

export const memberCreateSchema = z.object({
    abreviere: z.string().min(1).max(20),
    nume: z.string().min(1).max(300),
    numeJuridic: z.string().default(""),
    oras: z.string().default(""),
    judet: z.string().default(""),
    adresa: z.string().nullish(),
    dataInfiintarii: z.string().nullish(),
    presedinte: z.string().nullish(),
    telefon: z.string().nullish(),
    email: z.string().nullish(),
    logo: mediaUrlSchema.nullish(),
    socialLinks: z.record(z.string(), z.string()).default({}),
    categorii: z.array(z.enum(["fondator", "activ", "candidat", "potential"]))
        .default([]),
    ordine: z.number().int().default(0),
});

export const memberUpdateSchema = memberCreateSchema.partial();

export const teamCreateSchema = z.object({
    nume: z.string().min(1).max(300),
    functii: z.array(
        z.object({
            functie: z.string().min(1).max(300),
            categorie: z.enum(["birou", "extinsa"]),
        }),
    ).default([]),
    foto: mediaUrlSchema.nullish(),
    descriere: z.string().nullish(),
    oras: z.string().nullish(),
    email: z.string().nullish(),
    socials: z.array(z.object({ label: z.string(), url: z.string().url() }))
        .default([]),
    ordine: z.number().int().default(0),
});

export const teamUpdateSchema = teamCreateSchema.partial();

export const roleSchema = z.object({
    functie: z.string().min(1).max(300),
    categorie: z.enum(["birou", "extinsa"]),
    anStart: z.number().int().min(2000).max(2100).nullish(),
    anEnd: z.number().int().min(2000).max(2100).nullish(),
});

export const personCreateSchema = z.object({
    slug: slugSchema.optional(),
    nume: z.string().min(1).max(300),
    foto: mediaUrlSchema.nullish(),
    descriere: z.string().nullish(),
    oras: z.string().nullish(),
    email: z.string().nullish(),
    socials: z.array(
        z.object({ label: z.string().min(1), url: z.string().url() }),
    )
        .default([]),
    ordine: z.number().int().default(0),
});

export const personUpdateSchema = personCreateSchema.partial();

export const contentTypes = [
    "posts",
    "pages",
    "events",
    "members",
    "team",
    "people",
] as const;
export type ContentType = (typeof contentTypes)[number];

export function isContentType(value: string): value is ContentType {
    return (contentTypes as readonly string[]).includes(value);
}
