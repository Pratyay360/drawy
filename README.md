# Introducing Drawy

Drawy is a real-time collaborative drawing app powered by Excalidraw and built for the Cloudflare edge.

I wanted an Excalidraw-based app that supports multiple persistent boards and is easy to self-host. Drawy adds a collaborative backend using Cloudflare Durable Objects and D1 while keeping Excalidraw as the whiteboard experience. The Cloudflare edition also stores uploaded assets in R2 and runs the app and realtime rooms in a single Worker.

The goal is simple: deploy it yourself, create as many boards as you need, and collaborate in real time.

[![Drawy demo](https://img.youtube.com/vi/CLnAY4AO0yY/hqdefault.jpg)](https://www.youtube.com/watch?v=CLnAY4AO0yY "Drawy demo")

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FPratyay360%2Fdrawy&env=VITE_PARTYKIT_URL,PARTYKIT_SECRET,SESSION_SECRET&project-name=drawy&repository-name=drawy)

[Try Drawy](https://drawy.pratyay.online)

## Deploy to Cloudflare Workers

The Cloudflare edition uses D1 for data, R2 for uploaded assets, and a single Worker for the app and realtime rooms. It’s built with Nitro and targets the `cloudflare_module` preset.

The repository’s `wrangler.jsonc` contains the Worker configuration. To deploy:

```bash
bun install
bunx wrangler d1 create drawy
# Copy the returned database\_id into wrangler.jsonc
bunx wrangler r2 bucket create drawy-assets
bun run db:migrate:remote
bunx wrangler secret put SESSION\_SECRET
bun run build
bun run deploy
```
