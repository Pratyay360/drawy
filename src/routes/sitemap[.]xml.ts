import { createFileRoute } from "@tanstack/react-router";
import { siteUrl } from "#/lib/site";

/**
 * Indexable pages that do not need a session.
 *
 * The app home, the canvas editor and `/view/$id` share links are left out on
 * purpose: the first two redirect to /login for crawlers, and share links are
 * unlisted. `robots.txt` disallows all three.
 */
const PAGES = [
    "/login",
    "/about",
    "/help",
    "/changelog",
    "/contact",
    "/terms",
    "/privacy",
    "/cookies",
];

/** A sitemap must be well-formed XML, so escape anything in the URL. */
function escapeXml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

export const Route = createFileRoute("/sitemap.xml")({
    server: {
        handlers: {
            GET: () => {
                const urls = PAGES.map(
                    (path) => `  <url>\n    <loc>${escapeXml(siteUrl(path))}</loc>\n  </url>`,
                ).join("\n");

                const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;

                return new Response(body, {
                    headers: {
                        "content-type": "application/xml; charset=utf-8",
                        "cache-control": "public, max-age=3600",
                    },
                });
            },
        },
    },
});