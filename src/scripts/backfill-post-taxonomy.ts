// Backfills editorial categories and tags for published news posts.
//
// Local-only: this is content work against the working copy of the database.
//   TURSO_DATABASE_URL=file:.local-db/atlas-trial.db \
//     deno task db:seed:taxonomy

import { eq } from "drizzle-orm";
import { db } from "../lib/server/db.ts";
import { posts } from "../lib/server/schema.ts";

const databaseUrl = process.env.TURSO_DATABASE_URL ?? "";
if (!databaseUrl.startsWith("file:")) {
    throw new Error(
        `Refusing to rewrite post taxonomy in "${
            databaseUrl || "the default database"
        }". Set TURSO_DATABASE_URL to a local file: database.`,
    );
}

interface Taxonomy {
    category: string;
    tags: string[];
}

const taxonomy: Record<string, Taxonomy> = {
    "prima-editie-a-forumului-tinerilor-basarabeni-din-romania-s-a-incheiat-cu-succes-la-iasi":
        {
            category: "comunitate",
            tags: ["forumul-tinerilor", "iasi", "comunitate"],
        },
    "forumul-tinerilor-basarabeni-din-romania-editia-i-tineri-pentru-viitor": {
        category: "comunitate",
        tags: ["forumul-tinerilor", "iasi", "inscrieri"],
    },
    "tinerii-decid-viitorul-republicii-moldova-conferinta-la-parlament": {
        category: "reprezentare",
        tags: ["parlament", "republica-moldova", "dialog"],
    },
    "ftb-romania-cheama-tinerii-la-dialog-in-parlament": {
        category: "reprezentare",
        tags: ["parlament", "republica-moldova", "dialog"],
    },
    "o-noua-editie-de-succes-a-targului-universitatilor-din-romania": {
        category: "educatie",
        tags: ["targul-universitatilor", "admitere", "educatie"],
    },
    "gala-tinerilor-basarabeni-6-ani-de-reusite-si-eforturi-comune": {
        category: "comunitate",
        tags: ["gala-tinerilor", "aniversare", "comunitate"],
    },
    "federatia-tinerilor-basarabeni-din-romania-aniverseaza-trei-ani-de": {
        category: "organizatie",
        tags: ["aniversare", "organizatie"],
    },
    "summitul-tinerilor-din-republica-moldova-aripi-spre-viitor-2": {
        category: "comunitate",
        tags: ["summitul-tinerilor", "chisinau", "tineret"],
    },
    "175-tiner": {
        category: "comunitate",
        tags: ["summitul-tinerilor", "inscrieri", "tineret"],
    },
    "summitul-tinerilor-din-republica-moldova-aripi-spre-viitor": {
        category: "comunitate",
        tags: ["summitul-tinerilor", "inscrieri", "chisinau"],
    },
    "ftb-romania-a-organizat-in-perioada-4-7-iulie-targul-universitatilor-din-romania-2":
        {
            category: "educatie",
            tags: ["targul-universitatilor", "admitere", "educatie"],
        },
    "ftb-romania-a-organizat-gala-tinerilor-basarabeni-pentru-a-celebra-cinci-ani-de-activitate-2":
        {
            category: "comunitate",
            tags: ["gala-tinerilor", "aniversare", "comunitate"],
        },
    "federatia-tinerilor-basarabeni-din-romania-s-a-intalnit-la-chisinau-cu-presedintele-republicii-moldova-doamna-maia-sandu":
        {
            category: "reprezentare",
            tags: ["maia-sandu", "republica-moldova", "reprezentare"],
        },
    "federatia-tinerilor-basarabeni-s-a-intalnit-la-bucuresti-cu-doamna-ligia-deca":
        {
            category: "reprezentare",
            tags: ["ligia-deca", "educatie", "reprezentare"],
        },
    "summitul-tinerilor-din-republica-moldova-dor-de-radacini-un-succes-remarcabil-al-dezbaterii-si-inovatiei-tinerilor":
        {
            category: "comunitate",
            tags: ["summitul-tinerilor", "chisinau", "tineret"],
        },
    "summitul-tinerilor-din-republica-moldova-dor-de-radacini": {
        category: "comunitate",
        tags: ["summitul-tinerilor", "inscrieri", "chisinau"],
    },
    "ftb-romania-a-organizat-in-perioada-3-6-iulie-targul-universitatilor-din-romania":
        {
            category: "educatie",
            tags: ["targul-universitatilor", "admitere", "educatie"],
        },
    "esti-in-cautarea-unui-loc-de-munca": {
        category: "oportunitati",
        tags: ["locuri-de-munca", "cariera", "oportunitati"],
    },
    "program-de-internship-destinat-tinerilor-basarabeni": {
        category: "oportunitati",
        tags: ["internship", "cariera", "oportunitati"],
    },
    "ftb-romania-a-organizat-gala-tinerilor-basarabeni-pentru-a-celebra-patru-ani-de-activitate":
        {
            category: "comunitate",
            tags: ["gala-tinerilor", "aniversare", "comunitate"],
        },
    "ziua-de-27-martie-marcata-de-catre-studentii-basarabeni-in-mai-multe-orase-din-romania":
        {
            category: "comunitate",
            tags: ["27-martie", "unirea-basarabiei", "comunitate"],
        },
    "ei-sunt-tinerii-basarabeni-sefi-de-promotie-2022": {
        category: "educatie",
        tags: ["sefi-de-promotie", "absolventi", "educatie"],
    },
    "de-la-capatun-an-de-la-dobandirea-personalitatii-juridice-retrospectiva-celor-mai-provocatoare-realizari":
        {
            category: "organizatie",
            tags: ["aniversare", "personalitate-juridica", "organizatie"],
        },
    "am-lansat-proiectul-resurse-pentru-organizatii-de-tineret-din-republica-moldova-2":
        {
            category: "organizatie",
            tags: [
                "resurse-pentru-organizatii",
                "dezvoltare-organizationala",
                "rezultate",
            ],
        },
    "mesajul-federatiei-tinerilor-basarabeni-din-romania-cu-ocazia-implinirii-de-31-de-ani-de-la-independenta-republicii-moldova":
        {
            category: "comunitate",
            tags: ["independenta", "mesaj", "comunitate"],
        },
    "am-lansat-proiectul-resurse-pentru-organizatii-de-tineret-din-republica-moldova":
        {
            category: "organizatie",
            tags: [
                "resurse-pentru-organizatii",
                "dezvoltare-organizationala",
                "lansare",
            ],
        },
    "targul-universitatilor-din-romania-editia-a-xv-a": {
        category: "educatie",
        tags: ["targul-universitatilor", "admitere", "editia-a-xv-a"],
    },
    "alegeri-parlamentare-in-republica-moldova-cum-votam-in-romania": {
        category: "comunitate",
        tags: ["alegeri", "vot", "republica-moldova"],
    },
};

const rows = await db
    .select({ id: posts.id, slug: posts.slug })
    .from(posts);

let updated = 0;
const missing: string[] = [];
for (const row of rows) {
    const value = taxonomy[row.slug];
    if (!value) {
        missing.push(row.slug);
        continue;
    }
    await db
        .update(posts)
        .set({
            category: value.category,
            tags: value.tags,
            updatedAt: new Date(),
        })
        .where(eq(posts.id, row.id));
    updated++;
}

console.log(`Updated taxonomy for ${updated} posts.`);
if (missing.length > 0) {
    console.warn(`No taxonomy mapping for ${missing.length} posts:`);
    for (const slug of missing) console.warn(`  - ${slug}`);
}
