/** Used when `VITE_SITE_URL` is missing or is not a usable absolute URL. */
const DEFAULT_SITE_URL = "https://drawyparty.pratyay.online";

/**
 * Resolves the canonical production URL for the Drawy app.
 *
 * `VITE_SITE_URL` (e.g. in `.env`) overrides it for staging/preview
 * deployments, but the value is only trusted when it parses as an absolute
 * http(s) URL: a `.env` that is stored encrypted (sops) has its ciphertext
 * inlined instead of the real value, and that must never reach canonical
 * links, robots.txt or the sitemap.
 */
function resolveSiteUrl(): string {
    const configured: unknown = import.meta.env.VITE_SITE_URL;
    if (typeof configured === "string") {
        try {
            const url = new URL(configured);
            if (url.protocol === "http:" || url.protocol === "https:") {
                return `${url.origin}${url.pathname}`.replace(/\/$/, "");
            }
        } catch {
            // Not a URL — fall through to the default.
        }
    }
    return DEFAULT_SITE_URL;
}

export const SITE_URL = resolveSiteUrl();

/** Absolute URL for a path on this site, e.g. `siteUrl("/about")`. */
export function siteUrl(path: string): string {
    return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/** `rel="canonical"` tag pointing at `path`, so pages do not compete as duplicates. */
export function canonicalLink(path: string) {
    return { rel: "canonical", href: siteUrl(path) } as const;
}

/**
 * For pages that must stay out of search results: the authenticated app and
 * unlisted `/view` share links, which are reachable only by direct URL.
 */
export const NOINDEX_META = {
    name: "robots",
    content: "noindex, nofollow",
} as const;