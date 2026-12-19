/** Used when `VITE_SITE_URL` is missing or is not a usable absolute URL. */
const DEFAULT_SITE_URL = "https://drawy.pratyay.online";

export const SITE_NAME = "Drawy";

export const SITE_DESCRIPTION = "Drawy — a collaborative drawing workspace.";

/** 1200x630 share image served from `public/`. */
export const DEFAULT_OG_IMAGE = "/og-image.png";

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

interface SocialMetaOptions {
  title: string;
  description: string;
  /** Path on this site, used as the canonical Open Graph URL. */
  path: string;
  /** Root-relative path or absolute URL; defaults to the branded share image. */
  image?: string;
  type?: "website" | "article";
}

/**
 * Open Graph and Twitter Card tags for a page.
 *
 * Child routes replace the root route's tags with the same `property` or
 * `name`, so callers should pass every tag, even when it matches a default.
 */
export function socialMeta({
  title,
  description,
  path,
  image = DEFAULT_OG_IMAGE,
  type = "website",
}: SocialMetaOptions) {
  const imageUrl = /^https?:\/\//.test(image) ? image : siteUrl(image);

  return [
    { title },
    { name: "description", content: description },
    { property: "og:type", content: type },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:locale", content: "en_US" },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: siteUrl(path) },
    { property: "og:image", content: imageUrl },
    { property: "og:image:type", content: "image/png" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: title },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: imageUrl },
    { name: "twitter:image:alt", content: title },
  ];
}

/**
 * An inline JSON-LD script entry for a route's `head().scripts`. The `<` is
 * escaped so page data can never terminate the script tag early.
 */
export function jsonLd(data: Record<string, unknown>) {
  return {
    type: "application/ld+json",
    children: JSON.stringify(data).replace(/</g, "\\u003c"),
  } as const;
}

/** Site-wide `WebSite` schema, so search engines can attach the site name. */
export const WEBSITE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  url: SITE_URL,
  description: SITE_DESCRIPTION,
} as const;

/** `Organization` schema for the brand behind Drawy. */
export const ORGANIZATION_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: SITE_NAME,
  url: SITE_URL,
  logo: siteUrl("/icon-512.png"),
} as const;

/** `SoftwareApplication` schema describing the Drawy web app. */
export const SOFTWARE_APPLICATION_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE_NAME,
  applicationCategory: "DesignApplication",
  operatingSystem: "Web",
  url: SITE_URL,
  description:
    "Collaborative drawing workspace built on Excalidraw, with real-time multiplayer, version history and shareable links.",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
} as const;

/**
 * For pages that must stay out of search results: the authenticated app and
 * unlisted `/view` share links, which are reachable only by direct URL.
 */
export const NOINDEX_META = {
  name: "robots",
  content: "noindex, nofollow",
} as const;
