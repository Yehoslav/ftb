// One-time backfill: populates project_links from the hardcoded
// `proiectPosturi` map (posts) and from the static event→project map below
// (originalmente derivat din coloanele events.proiect_slug /
// proiect_editie_slug, măigrate apoi în project_links).
//
// Safe to re-run: INSERT OR IGNORE + unique index dedupe.
// Run against a target DB:
//   deno task db:seed:links                      (remote, din .env)
//   TURSO_DATABASE_URL=file:local.db deno task db:seed:links

import { db, schema } from "../lib/server/db.ts";
import { projectLinks } from "../lib/server/schema.ts";

// Harta originală articol → proiect (sursă: configurare hardcodată,
// mutată aici după migrarea relațiilor în tabelul project_links).
const proiectPosturi: Record<string, string[]> = {
    admiteri: [
        "o-noua-editie-de-succes-a-targului-universitatilor-din-romania",
        "ftb-romania-a-organizat-in-perioada-4-7-iulie-targul-universitatilor-din-romania-2",
        "federatia-tinerilor-basarabeni-s-a-intalnit-la-bucuresti-cu-doamna-ligia-deca",
    ],
    "targul-universitatilor": [
        "o-noua-editie-de-succes-a-targului-universitatilor-din-romania",
        "ftb-romania-a-organizat-in-perioada-4-7-iulie-targul-universitatilor-din-romania-2",
        "ftb-romania-a-organizat-in-perioada-3-6-iulie-targul-universitatilor-din-romania",
    ],
    "summitul-tinerilor": [
        "summitul-tinerilor-din-republica-moldova-aripi-spre-viitor-2",
        "175-tiner",
        "summitul-tinerilor-din-republica-moldova-aripi-spre-viitor",
        "summitul-tinerilor-din-republica-moldova-dor-de-radacini-un-succes-remarcabil-al-dezbaterii-si-inovatiei-tinerilor",
    ],
    "ziua-nationala": [
        "ziua-de-27-martie-marcata-de-catre-studentii-basarabeni-in-mai-multe-orase-din-romania",
        "mesajul-federatiei-tinerilor-basarabeni-din-romania-cu-ocazia-implinirii-de-31-de-ani-de-la-independenta-republicii-moldova",
    ],
    "save-ukraine": [],
    resurse: [
        "am-lansat-proiectul-resurse-pentru-organizatii-de-tineret-din-republica-moldova-2",
        "am-lansat-proiectul-resurse-pentru-organizatii-de-tineret-din-republica-moldova",
    ],
};

// Harta eveniment → [proiect hub, ediție] (egală cu ce s-a migrat din coloane)
const evenimentProiecte: Record<string, string[]> = {
    "conferinta-de-presa-targul-universitatilor": [
        "targul-universitatilor",
        "targul-universitatilor-2026",
    ],
    "resurse-pentru-organizatii-de-tineret-din-republica-moldova": ["resurse"],
    "save-ukraine-response-plan": ["save-ukraine"],
    "targul-universitatilor-balti": [
        "targul-universitatilor",
        "targul-universitatilor-2026",
    ],
    "targul-universitatilor-chisinau": [
        "targul-universitatilor",
        "targul-universitatilor-2026",
    ],
    "targul-universitatilor-comrat": [
        "targul-universitatilor",
        "targul-universitatilor-2026",
    ],
    "targul-universitatilor-ungheni": [
        "targul-universitatilor",
        "targul-universitatilor-2026",
    ],
    "ziua-nationala-a-romaniei": ["ziua-nationala", "ziua-nationala-2026"],
};

type NewLink = typeof projectLinks.$inferInsert;

async function postSlugsExistente(): Promise<Set<string>> {
    const rows = await db.select({ slug: schema.posts.slug }).from(
        schema.posts,
    );
    return new Set(rows.map((r) => r.slug));
}

async function eventSlugsExistente(): Promise<Set<string>> {
    const rows = await db.select({ slug: schema.events.slug }).from(
        schema.events,
    );
    return new Set(rows.map((r) => r.slug));
}

async function main() {
    const existente = await postSlugsExistente();
    const eventExistente = await eventSlugsExistente();
    const links: NewLink[] = [];

    for (const [proiectSlug, slugs] of Object.entries(proiectPosturi)) {
        for (const slug of slugs) {
            if (!existente.has(slug)) {
                console.warn(`posts: slug inexistent, sărit: ${slug}`);
                continue;
            }
            links.push({
                projectSlug: proiectSlug,
                contentType: "post",
                contentSlug: slug,
            });
        }
    }

    for (const [eventSlug, proiecte] of Object.entries(evenimentProiecte)) {
        if (!eventExistente.has(eventSlug)) {
            console.warn(`events: slug inexistent, sărit: ${eventSlug}`);
            continue;
        }
        for (const proiectSlug of proiecte) {
            links.push({
                projectSlug: proiectSlug,
                contentType: "event",
                contentSlug: eventSlug,
            });
        }
    }

    for (const link of links) {
        await db.insert(projectLinks).values(link).onConflictDoNothing();
    }

    console.log(`project_links backfill: ${links.length} legături inserate`);
    const peTip = new Map<string, number>();
    for (const l of links) {
        peTip.set(l.contentType, (peTip.get(l.contentType) ?? 0) + 1);
    }
    for (const [tip, n] of peTip) console.log(`  ${tip}: ${n}`);
}

await main();
process.exit(0);