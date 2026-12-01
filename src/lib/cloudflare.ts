import { env } from "cloudflare:workers";

/** The Cloudflare resources this app binds in wrangler.jsonc. */
export interface AppBindings {
    /** D1 database holding users, canvases and canvas versions. */
    DB: D1Database;
    /** R2 bucket holding uploaded canvas assets. */
    FILES: R2Bucket;
    /** HMAC/PBKDF2 secret used to sign session cookies. */
    SESSION_SECRET: string;
}

/**
 * Bindings for the current Worker. `cloudflare:workers` exposes the same
 * object wrangler passes to `fetch`, so nothing has to be threaded through
 * request context.
 */
export function getEnv(): AppBindings {
    return env as unknown as AppBindings;
}