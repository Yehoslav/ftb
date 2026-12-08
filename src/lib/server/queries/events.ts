import { eq } from "drizzle-orm";
import { db } from "../db";
import { type Event, events } from "../schema";
import type { Eveniment } from "$lib/data/evenimente";
import { getAtlasImageDimensionsByUrls } from "../mediaDimensions";
import { atlasIdFromUrl } from "$lib/utils/atlasImage";

export function toEveniment(row: Event): Eveniment {
    return {
        slug: row.slug,
        title: row.title,
        date: row.date,
        dateEnd: row.dateEnd ?? undefined,
        location: row.location,
        description: row.description,
        image: row.image ?? undefined,
        duration: row.duration ?? undefined,
        financedBy: row.financedByLabel && row.financedByUrl
            ? { label: row.financedByLabel, url: row.financedByUrl }
            : undefined,
        activities: row.activities,
        stats: row.stats,
        gallery: row.gallery,
        email: row.email,
        phone: row.phone,
        registrationUrl: row.registrationUrl ?? undefined,
    };
}

async function addImageDimensions(rows: Event[]): Promise<Eveniment[]> {
    const dimensions = await getAtlasImageDimensionsByUrls(
        rows.flatMap((row) => [row.image, ...row.gallery]),
    );

    return rows.map((row) => {
        const event = toEveniment(row);
        const imageId = event.image ? atlasIdFromUrl(event.image) : null;
        const imageDimensions = imageId ? dimensions.get(imageId) : undefined;
        return {
            ...event,
            imageWidth: imageDimensions?.width,
            imageHeight: imageDimensions?.height,
            galleryDimensions: event.gallery.map((url) => {
                const id = atlasIdFromUrl(url);
                return id ? dimensions.get(id) ?? null : null;
            }),
        };
    });
}

export async function getPublishedEvents(): Promise<Eveniment[]> {
    const rows = await db.select().from(events).where(
        eq(events.status, "published"),
    );
    return addImageDimensions(rows);
}

export async function getEventBySlug(slug: string): Promise<Eveniment | null> {
    const [row] = await db
        .select()
        .from(events)
        .where(eq(events.slug, slug));
    return row ? (await addImageDimensions([row]))[0] : null;
}
