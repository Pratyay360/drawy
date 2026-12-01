import { createFileRoute } from "@tanstack/react-router";
import { siteUrl } from "#/lib/site";

export const Route = createFileRoute("/robots.txt")({
    server: {
        handlers: {
            GET: () => {
                const body = `User-agent: *
Allow: /

# Authenticated app and the API behind it. These redirect to /login for
# anonymous crawlers, so there is nothing to index.
Disallow: /canvas/
Disallow: /api/

# Unlisted read-only share links.
Disallow: /view/

# R2 bucket that serves user-uploaded canvas assets.
Disallow: /assets/

Sitemap: ${siteUrl("/sitemap.xml")}
`;

                return new Response(body, {
                    headers: {
                        "content-type": "text/plain; charset=utf-8",
                        "cache-control": "public, max-age=3600",
                    },
                });
            },
        },
    },
});