import { sentryTanstackStart } from "@sentry/tanstackstart-react/vite";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
  build: {
    chunkSizeWarningLimit: 2000,
    rolldownOptions: {
      external: ["cloudflare:workers"],
    },
  },
  server: {
    allowedHosts: true,
  },
  ssr: {
    external: ["@excalidraw/excalidraw", "@excalidraw/laser-pointer"],
    noExternal: [],
  },
  plugins: [
    tanstackStart({
      prerender: {
        enabled: true,
        crawlLinks: true, // Discovers all linkable pages
      },
      sitemap: {
        enabled: true,
        host: "https://drawy.pratyay.online",
      },
    }),
    react(),
    tailwindcss(),
    nitro({
      preset: "cloudflare_module",
      // Nitro's prerender step starts this command; `npx` is not always
      // available (e.g. mise-managed Node), so run the local wrangler via bun.
      commands: { preview: "bunx wrangler --cwd ./ dev" },
      cloudflare: { deployConfig: false },
      sourcemap: true,
      features: {
        websocket: true,
      },
      rollupConfig: {
        external: ["@excalidraw/excalidraw", "@excalidraw/laser-pointer"],
        output: {
          banner:
            "if(typeof globalThis.requestAnimationFrame==='undefined')globalThis.requestAnimationFrame=cb=>setTimeout(()=>cb(Date.now()),0);if(typeof globalThis.cancelAnimationFrame==='undefined')globalThis.cancelAnimationFrame=id=>clearTimeout(id);try{var requestAnimationFrame=globalThis.requestAnimationFrame;var cancelAnimationFrame=globalThis.cancelAnimationFrame;}catch(e){}",
        },
      },
    }),
    // Keep Sentry last so its build-time plugins see the final output.
    sentryTanstackStart({
      org: "pratyaymustafi",
      project: "drawy",
      authToken: process.env.SENTRY_AUTH_TOKEN,
    }),
  ],
} as unknown as Parameters<typeof defineConfig>[0]);
