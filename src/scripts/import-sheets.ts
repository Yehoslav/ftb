// One-time import: reads the live Google Sheets "Membri" and "Echipa" tabs
// and upserts them into the local DB (members by `nume`, team by `nume`).
//
// After this script, the CMS admin becomes the source of truth for echipă +
// membri. The old `db:seed:data` task (which full-replaced members/team from
// hardcoded fallbacks) has been removed; do not reintroduce a bulk seed over
// tables that admins edit.
//
// Run: deno task db:import:sheets  (needs .env with GOOGLE_SHEETS_API_KEY,
// GOOGLE_SHEETS_ID and optionally TURSO_DATABASE_URL / TURSO_AUTH_TOKEN)

import { eq } from "drizzle-orm";
import { db, schema } from "../lib/server/db.ts";
import { members, type NewMember, team } from "../lib/server/schema.ts";
import type { Membru } from "../lib/data/membre.ts";

const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
const apiKey = process.env.GOOGLE_SHEETS_API_KEY;
const sheetId = process.env.GOOGLE_SHEETS_ID;

if (!apiKey || !sheetId) {
    console.error(
        "Lipsesc GOOGLE_SHEETS_API_KEY / GOOGLE_SHEETS_ID din mediu (verifică .env, rulează cu --env-file).",
    );
    process.exit(1);
}

async function fetchValues(range: string): Promise<string[][]> {
    const resp = await fetch(
        `${SHEETS_API}/${sheetId}/values/${range}?key=${apiKey}`,
    );
    if (!resp.ok) {
        throw new Error(
            `Google Sheets API responded with ${resp.status} for range ${range}`,
        );
    }
    const json = await resp.json() as { values?: string[][] };
    if (!json.values) {
        throw new Error(
            `Google Sheets API returned no values for range ${range}`,
        );
    }
    return json.values;
}

const CATEGORII_VALID = new Set<string>([
    "fondator",
    "activ",
    "candidat",
    "potential",
]);

function memberRow(
    header: string[],
    row: string[],
): { nume: string; valori: Omit<NewMember, "nume"> } | null {
    const cell = (col: string) => row[header.indexOf(col)]?.trim() ?? "";
    const nume = cell("nume");
    if (!nume) return null;

    const categorii = cell("categorii")
        .split("|")
        .map((c) => c.trim())
        .filter((c): c is Membru["categorii"][number] =>
            CATEGORII_VALID.has(c)
        );

    let socialLinks: Record<string, string> = {};
    const socialRaw = cell("social");
    if (socialRaw) {
        try {
            socialLinks = JSON.parse(socialRaw) as Record<string, string>;
        } catch {
            // ignore malformed JSON in the social column
        }
    }

    return {
        nume,
        valori: {
            abreviere: cell("abreviere"),
            numeJuridic: cell("numeJuridic"),
            oras: cell("oras"),
            judet: cell("judet"),
            adresa: cell("adresa") || null,
            dataInfiintarii: cell("dataInfiintarii") || null,
            presedinte: cell("presedinte") || null,
            telefon: cell("telefon") || null,
            email: cell("email") || null,
            logo: cell("logo") || null,
            socialLinks,
            categorii,
        },
    };
}

interface SheetsTeamRow {
    nume: string;
    functie: string;
    categorie: "birou" | "extinsa";
    foto: string | null;
}

function teamRow(
    header: string[],
    row: string[],
): SheetsTeamRow | null {
    const cell = (col: string) => row[header.indexOf(col)]?.trim() ?? "";
    const nume = cell("nume");
    const categorie = cell("categorie");
    if (!nume) return null;
    if (categorie !== "birou" && categorie !== "extinsa") return null;
    return {
        nume,
        functie: cell("rol"),
        categorie,
        foto: cell("foto") || null,
    };
}

function mergeTeamRows(header: string[], rows: string[][]) {
    type FunctieEchipa = { functie: string; categorie: "birou" | "extinsa" };
    const byKey = new Map<
        string,
        { nume: string; functii: FunctieEchipa[]; foto: string | null }
    >();
    for (const row of rows) {
        const parsed = teamRow(header, row);
        if (!parsed) continue;
        const key = parsed.nume.trim().toLowerCase();
        const person = byKey.get(key);
        if (person) {
            if (
                parsed.functie &&
                !person.functii.some(
                    (f) =>
                        f.functie === parsed.functie &&
                        f.categorie === parsed.categorie,
                )
            ) {
                person.functii.push({
                    functie: parsed.functie,
                    categorie: parsed.categorie,
                });
            }
            if (!person.foto && parsed.foto) person.foto = parsed.foto;
        } else {
            byKey.set(key, {
                nume: parsed.nume.trim(),
                functii: parsed.functie
                    ? [{ functie: parsed.functie, categorie: parsed.categorie }]
                    : [],
                foto: parsed.foto,
            });
        }
    }
    return byKey;
}

export async function importSheets(): Promise<
    { membri: number; echipa: number }
> {
    const membriValues = await fetchValues("Membri!A1:M");
    const [membriHeader, ...membriRows] = membriValues;
    if (!membriHeader) {
        throw new Error("Google Sheets: header row lipsă în tab-ul Membri");
    }

    const existingMembers = await db
        .select({ id: members.id, nume: members.nume })
        .from(members);
    const memberIds = new Map(
        existingMembers.map((m) => [m.nume.trim().toLowerCase(), m.id]),
    );

    let membri = 0;
    let ordineMembru = 0;
    for (const row of membriRows) {
        const parsed = memberRow(membriHeader, row);
        if (!parsed) continue;
        const key = parsed.nume.trim().toLowerCase();
        const id = memberIds.get(key);
        const valori = {
            ...parsed.valori,
            nume: parsed.nume,
            ordine: ordineMembru,
        };
        if (id !== undefined) {
            await db.update(members).set(valori).where(eq(members.id, id));
        } else {
            await db.insert(members).values(valori);
        }
        membri++;
        ordineMembru++;
    }

    const echipaValues = await fetchValues("Echipa!A1:D");
    const [echipaHeader, ...echipaRows] = echipaValues;
    if (!echipaHeader) {
        throw new Error("Google Sheets: header row lipsă în tab-ul Echipa");
    }

    const byKey = mergeTeamRows(echipaHeader, echipaRows);

    const existingTeam = await db
        .select({ id: team.id, nume: team.nume })
        .from(team);
    const keptIds = new Set<number>();

    let echipa = 0;
    let ordineEchipa = 0;
    for (const [key, person] of byKey) {
        const existingId = existingTeam.find(
            (t) => t.nume.trim().toLowerCase() === key,
        )?.id;
        // Preserve richer fields (descriere/oras/email/socials) that the sheet
        // tab does not carry — only refresh what the sheet actually has.
        const valori = {
            nume: person.nume,
            functii: person.functii,
            foto: person.foto,
            ordine: ordineEchipa,
        };
        if (existingId !== undefined) {
            await db.update(team).set(valori).where(eq(team.id, existingId));
            keptIds.add(existingId);
        } else {
            const [inserted] = await db.insert(team).values(valori).returning({
                id: team.id,
            });
            keptIds.add(inserted.id);
        }
        echipa++;
        ordineEchipa++;
    }

    // Persons that appear multiple times in the sheet are merged into one row;
    // drop the leftover duplicate rows so each person has exactly one entry.
    for (const row of existingTeam) {
        if (byKey.has(row.nume.trim().toLowerCase()) && !keptIds.has(row.id)) {
            await db.delete(team).where(eq(team.id, row.id));
        }
    }

    return { membri, echipa };
}

if (import.meta.main) {
    importSheets()
        .then((r) => {
            console.log(
                `import-sheets: ${r.membri} organizații membre, ${r.echipa} membri echipă`,
            );
            process.exit(0);
        })
        .catch((err) => {
            console.error("Importul din Sheets a eșuat:", err);
            process.exit(1);
        });
}
