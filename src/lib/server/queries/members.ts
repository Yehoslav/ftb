import { asc } from "drizzle-orm";
import { db } from "../db";
import { type Member, members, team, type TeamMember } from "../schema";
import type { Membru } from "$lib/data/membre";
import type { MembruEchipa } from "$lib/data/echipa";
import { getAtlasImageDimensionsByUrls } from "../mediaDimensions";
import { atlasIdFromUrl } from "$lib/utils/atlasImage";

export function toMembru(row: Member): Membru {
    return {
        abreviere: row.abreviere,
        nume: row.nume,
        numeJuridic: row.numeJuridic,
        oras: row.oras,
        judet: row.judet,
        adresa: row.adresa ?? undefined,
        dataInfiintarii: row.dataInfiintarii ?? undefined,
        presedinte: row.presedinte ?? undefined,
        telefon: row.telefon ?? undefined,
        email: row.email ?? undefined,
        logo: row.logo ?? undefined,
        socialLinks: row.socialLinks,
        categorii: row.categorii,
    };
}

export function toMembruEchipa(row: TeamMember): MembruEchipa {
    return {
        nume: row.nume,
        functii: row.functii,
        foto: row.foto ?? undefined,
        descriere: row.descriere ?? undefined,
        oras: row.oras ?? undefined,
        email: row.email ?? undefined,
        socials: row.socials.length ? row.socials : undefined,
    };
}

export async function getMembri(): Promise<Membru[]> {
    const rows = await db.select().from(members).orderBy(
        asc(members.ordine),
        asc(members.id),
    );
    const dimensions = await getAtlasImageDimensionsByUrls(
        rows.map((row) => row.logo),
    );
    return rows.map((row) => {
        const member = toMembru(row);
        const id = row.logo ? atlasIdFromUrl(row.logo) : null;
        const size = id ? dimensions.get(id) : undefined;
        return {
            ...member,
            logoWidth: size?.width,
            logoHeight: size?.height,
        };
    });
}

export async function getEchipa(): Promise<MembruEchipa[]> {
    const rows = await db.select().from(team).orderBy(
        asc(team.ordine),
        asc(team.id),
    );
    const dimensions = await getAtlasImageDimensionsByUrls(
        rows.map((row) => row.foto),
    );
    return rows.map((row) => {
        const member = toMembruEchipa(row);
        const id = row.foto ? atlasIdFromUrl(row.foto) : null;
        const size = id ? dimensions.get(id) : undefined;
        return {
            ...member,
            fotoWidth: size?.width,
            fotoHeight: size?.height,
        };
    });
}
