import { getPublishedPostSlugs } from "$lib/server/queries/posts";
import { getPublishedGuides } from "$lib/server/queries/pages";
import { getPublishedEvents } from "$lib/server/queries/events";

export async function GET() {
    const staticPages = [
        { loc: "/", priority: "1.0" },
        { loc: "/admitere", priority: "0.9" },
        { loc: "/student-in-romania", priority: "0.7" },
        { loc: "/organizatii-studentesti", priority: "0.8" },
        { loc: "/org", priority: "0.8" },
        { loc: "/org/structura-organizatie", priority: "0.7" },
        { loc: "/org/transparenta", priority: "0.6" },
        { loc: "/org/manual", priority: "0.5" },
        { loc: "/noutati", priority: "0.9" },
        { loc: "/evenimente", priority: "0.7" },
        { loc: "/contact", priority: "0.6" },
        { loc: "/ghiduri", priority: "0.7" },
    ];

    const manualPages = [
        { loc: "/org/manual/nou-in-bc", priority: "0.5" },
        { loc: "/org/manual/organizare-evenimente", priority: "0.5" },
        { loc: "/org/manual/sabloane", priority: "0.5" },
    ];

    const ghiduriPages = (await getPublishedGuides().catch(() => [])).map(
        (item) => ({
            loc: `/ghiduri/${item.slug}`,
            priority: "0.6",
        }),
    );

    const evenimente = await getPublishedEvents();

    const evenimentePages = evenimente.map((ev) => ({
        loc: `/evenimente/${ev.slug}`,
        priority: "0.6",
    }));

    let newsPages: Array<{ loc: string; priority: string; lastmod?: string }> =
        [];

    try {
        const posts = await getPublishedPostSlugs(100);
        newsPages = posts.map((post) => ({
            loc: `/noutati/${post.slug}`,
            priority: "0.6",
        }));
    } catch {
        // DB indisponibil — sitemap funcționează pentru paginile statice
    }

    const urls = [
        ...staticPages,
        ...manualPages,
        ...ghiduriPages,
        ...evenimentePages,
        ...newsPages,
    ]
        .map(
            (p) =>
                `  <url>
    <loc>https://ftbromania.ro${p.loc}</loc>
    <priority>${p.priority}</priority>
   </url>`,
        )
        .join("\n");

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;

    return new Response(xml, {
        headers: { "Content-Type": "application/xml; charset=utf-8" },
    });
}
