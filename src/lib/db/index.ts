import { drizzle } from "drizzle-orm/d1";

import { getEnv } from "#/lib/cloudflare";
import * as schema from "./schema";

/**
 * D1 is queried through the Worker binding, so there is no connection pool,
 * no TCP socket and no credentials to manage: every query is one binding call
 * that Cloudflare routes to the database.
 */
export function getDb() {
    const { DB } = getEnv();
    if (!DB) {
        throw new Error("D1 binding `DB` is missing; add d1_databases to wrangler.jsonc.");
    }
    return drizzle(DB, { schema });
}