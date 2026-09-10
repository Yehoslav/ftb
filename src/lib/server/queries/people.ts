import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "../db";
import {
    type Person,
    type PersonRole,
    people,
    peopleRoles,
    posts,
} from "../schema";

export interface PersonWithRoles extends Person {
    roles: PersonRole[];
}

/** Toate rolurile unei persoane (curente + istoric). */
export async function getPeopleWithRoles(): Promise<PersonWithRoles[]> {
    const [rows, roles] = await Promise.all([
        db.select().from(people).orderBy(asc(people.ordine), asc(people.nume)),
        db.select().from(peopleRoles).orderBy(asc(peopleRoles.ordine)),
    ]);
    const byPerson = new Map<number, PersonRole[]>();
    for (const role of roles) {
        const list = byPerson.get(role.personId) ?? [];
        list.push(role);
        byPerson.set(role.personId, list);
    }
    return rows.map((person) => ({
        ...person,
        roles: byPerson.get(person.id) ?? [],
    }));
}

export async function getPersonBySlug(
    slug: string,
): Promise<PersonWithRoles | null> {
    const [person] = await db.select().from(people).where(
        eq(people.slug, slug),
    );
    if (!person) return null;
    const roles = await db.select().from(peopleRoles)
        .where(eq(peopleRoles.personId, person.id))
        .orderBy(asc(peopleRoles.ordine));
    return { ...person, roles };
}

export async function getPersonById(
    id: number,
): Promise<PersonWithRoles | null> {
    const [person] = await db.select().from(people).where(eq(people.id, id));
    if (!person) return null;
    const roles = await db.select().from(peopleRoles)
        .where(eq(peopleRoles.personId, person.id))
        .orderBy(asc(peopleRoles.ordine));
    return { ...person, roles };
}

export interface PostAuthor {
    id: number;
    slug: string;
    nume: string;
    foto: string | null;
    descriere: string | null;
    functii: string[];
}

/** Autorul unui articol, cu funcțiile sale curente (mandate active). */
export async function getAuthorForPost(
    postId: number,
): Promise<PostAuthor | null> {
    const [post] = await db
        .select({ personId: posts.authorPersonId })
        .from(posts)
        .where(eq(posts.id, postId));
    if (!post?.personId) return null;
    const [person] = await db
        .select({
            id: people.id,
            slug: people.slug,
            nume: people.nume,
            foto: people.foto,
            descriere: people.descriere,
        })
        .from(people)
        .where(eq(people.id, post.personId));
    if (!person) return null;
    const roles = await db
        .select({ functie: peopleRoles.functie })
        .from(peopleRoles)
        .where(and(eq(peopleRoles.personId, person.id), isNull(peopleRoles.anEnd)))
        .orderBy(asc(peopleRoles.ordine));
    return {
        ...person,
        functii: roles.map((r) => r.functie),
    };
}
