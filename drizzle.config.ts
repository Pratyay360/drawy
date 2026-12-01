import { defineConfig } from "drizzle-kit";

// D1 is SQLite; drizzle-kit only generates the migration SQL here. Applying it
// is wrangler's job (`bun run db:migrate:local` / `db:migrate:remote`), because
// D1 is reached through a Worker binding rather than a connection URL.
export default defineConfig({
    schema: "./src/lib/db/schema.ts",
    out: "./drizzle",
    dialect: "sqlite",
});