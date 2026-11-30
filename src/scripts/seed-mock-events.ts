// Seeds a few future events for local UI work only.
//
// Refuses to run against anything except a local file database. Never point
// this at the remote Turso database:
//   TURSO_DATABASE_URL=file:.local-db/atlas-trial.db \
//     deno task db:seed:mock-events

import { eq } from "drizzle-orm";
import { db } from "../lib/server/db.ts";
import { events } from "../lib/server/schema.ts";

const databaseUrl = process.env.TURSO_DATABASE_URL ?? "";
if (!databaseUrl.startsWith("file:")) {
    throw new Error(
        `Refusing to seed mock events into "${
            databaseUrl || "the default database"
        }". Set TURSO_DATABASE_URL to a local file: database.`,
    );
}

function inDays(days: number): string {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10);
}

const mockEvents = [
    {
        slug: "mock-atelier-orientare-academica",
        title: "Atelier de orientare academică",
        date: inDays(14),
        dateEnd: null,
        location: "București",
        description:
            "Alege facultatea potrivită și pregătește dosarul de admitere împreună cu echipa FTB.",
        content: null,
        image: null,
        duration: "2 ore",
        financedByLabel: null,
        financedByUrl: null,
        activities: [
            "Alegerea facultății",
            "Dosarul de admitere",
            "Sesiune de întrebări",
        ],
        stats: [],
        gallery: [],
        email: "contact@ftbromania.ro",
        phone: "",
        registrationUrl: "https://ftbromania.ro/contact",
        status: "published" as const,
    },
    {
        slug: "mock-intalnire-comunitati-basarabene",
        title: "Întâlnirea comunităților basarabene",
        date: inDays(30),
        dateEnd: null,
        location: "Cluj-Napoca",
        description:
            "O seară de networking pentru studenții basarabeni din Cluj-Napoca și asociațiile locale.",
        content: null,
        image: null,
        duration: "3 ore",
        financedByLabel: null,
        financedByUrl: null,
        activities: [
            "Prezentarea asociațiilor",
            "Networking",
            "Planuri pentru semestrul următor",
        ],
        stats: [],
        gallery: [],
        email: "contact@ftbromania.ro",
        phone: "",
        registrationUrl: null,
        status: "published" as const,
    },
    {
        slug: "mock-targ-universitati-primavara",
        title: "Târgul Universităților din România — ediția de primăvară",
        date: inDays(45),
        dateEnd: inDays(47),
        location: "Iași",
        description:
            "Trei zile de întâlniri cu universități, sesiuni de orientare și discuții despre admitere.",
        content: null,
        image: null,
        duration: "3 zile",
        financedByLabel: null,
        financedByUrl: null,
        activities: [
            "Standuri universitare",
            "Prezentări",
            "Consiliere individuală",
        ],
        stats: [],
        gallery: [],
        email: "contact@ftbromania.ro",
        phone: "",
        registrationUrl: "https://ftbromania.ro/contact",
        status: "published" as const,
    },
    {
        slug: "mock-voluntariat-ftb",
        title: "Voluntariat în echipa FTB",
        date: inDays(21),
        dateEnd: null,
        location: "Online",
        description:
            "Află cum poți contribui la evenimentele FTB: comunicare, logistică și sprijin pentru participanți.",
        content: null,
        image: null,
        duration: "1 oră",
        financedByLabel: null,
        financedByUrl: null,
        activities: [
            "Roluri de voluntar",
            "Cum funcționează un eveniment",
            "Întrebări",
        ],
        stats: [],
        gallery: [],
        email: "contact@ftbromania.ro",
        phone: "",
        registrationUrl: "https://ftbromania.ro/contact",
        status: "published" as const,
    },
];

for (const event of mockEvents) {
    const [existing] = await db
        .select({ id: events.id })
        .from(events)
        .where(eq(events.slug, event.slug));

    if (existing) {
        await db
            .update(events)
            .set({ ...event, updatedAt: new Date() })
            .where(eq(events.id, existing.id));
        console.log(`updated ${event.slug}`);
    } else {
        await db.insert(events).values(event);
        console.log(`inserted ${event.slug}`);
    }
}

console.log(`Seeded ${mockEvents.length} mock events into ${databaseUrl}.`);
