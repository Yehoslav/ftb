// One-time backfill: seeds `people` + `people_roles` from the legacy
// `team` table (one row per person, functii JSON → role rows).
// Momentum: anStart/anEnd rămân NULL (funcțiile actuale = în curs).
// Safe to re-run: persoanele se caută după slug, rolurile se adaugă
// doar dacă persoana nu are încă roluri.
// Run against a target DB:
//   deno task db:seed:people                     (remote, din .env)
//   TURSO_DATABASE_URL=file:local.db deno task db:seed:people

import { count, eq } from "drizzle-orm";
import { db } from "../lib/server/db.ts";
import { people, peopleRoles, team } from "../lib/server/schema.ts";
import { slugify } from "../lib/utils/slugify.ts";

type Functie = { functie: string; categorie: "birou" | "extinsa" };
type TeamRow = typeof team.$inferSelect;

const norm = (s: string) =>
    s.toLocaleLowerCase("ro").normalize("NFD").replace(/\p{Diacritic}/gu, "")
        .trim();

const teamRows: TeamRow[] = await db.select().from(team);

// Merge pe nume normalizat (ca la importul din Sheets: rânduri duplicate
// cu același nume devin o singură persoană cu funcțiile combinate).
const grupate = new Map<
    string,
    { nume: string; functii: Functie[]; sursa: TeamRow }
>();
for (const row of teamRows) {
    const key = norm(row.nume);
    if (grupate.has(key)) {
        const existing = grupate.get(key)!;
        existing.functii.push(...(row.functii as Functie[]));
        console.warn(`⚠ nume duplicat în team, combinat: ${row.nume}`);
    } else {
        grupate.set(key, {
            nume: row.nume,
            functii: [...(row.functii as Functie[])],
            sursa: row,
        });
    }
}

let created = 0;
let rolesCreated = 0;

for (const { nume, functii, sursa } of grupate.values()) {
    let slug = slugify(nume);
    for (let i = 2; i < 50; i++) {
        const clash = await db.select({ id: people.id }).from(people)
            .where(eq(people.slug, slug));
        if (clash.length === 0) break;
        slug = `${slugify(nume)}-${i}`;
    }

    let person = (await db.select({ id: people.id }).from(people)
        .where(eq(people.slug, slug)))[0];
    if (!person) {
        const inserted = await db.insert(people).values({
            slug,
            nume: sursa.nume,
            foto: sursa.foto,
            descriere: sursa.descriere,
            oras: sursa.oras,
            email: sursa.email,
            socials: JSON.parse(JSON.stringify(sursa.socials ?? [])),
            ordine: sursa.ordine,
        }).returning({ id: people.id });
        person = inserted[0];
        created++;
        console.log(`+ persoană: ${sursa.nume} (${slug})`);
    }

    // Roluri: dedupe (functie, categorie); adăugate doar dacă persoana nu are niciun rol.
    const existingRoles = await db.select({ id: peopleRoles.id })
        .from(peopleRoles).where(eq(peopleRoles.personId, person.id));
    if (existingRoles.length > 0) continue;

    const seen = new Set<string>();
    for (let i = 0; i < functii.length; i++) {
        const f = functii[i];
        const key = `${norm(f.functie)}|${f.categorie}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await db.insert(peopleRoles).values({
            personId: person.id,
            functie: f.functie,
            categorie: f.categorie,
            anStart: null,
            anEnd: null,
            ordine: i,
        });
        rolesCreated++;
    }
}

const [{ total }] = await db.select({ total: count() }).from(people);

console.log(
    `Gata: ${created} persoane create, ${rolesCreated} roluri create (total în tabel: ${total}).`,
);
