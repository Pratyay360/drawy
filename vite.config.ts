import { sentryTanstackStart } from "@sentry/tanstackstart-react/vite";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import sitemap from "vite-plugin-sitemap";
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
		devtools({
			injectSource: { enabled: true },
			consolePiping: {
				enabled: true,
				levels: ["log", "warn", "error", "info", "debug"],
			},
		}),
		tanstackStart({
			// Prerendering renders every page in one process, which drifts React's
			// useId counter. The static markup then hydrates against fresh client IDs
			// and throws React #418. Pages are SSR'd at runtime instead.
			prerender: { enabled: false },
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
		// Prerender is off, so generate the sitemap from the public routes directly.
		// "/" is left out: it is the authenticated workspace, which redirects to
		// /login when signed out and carries a noindex tag either way.
		sitemap({
			hostname: process.env.VITE_SITE_URL,
			outDir: ".output/public",
			generateRobotsTxt: false,
			priority: {
				"*": 0.5,
				"/about": 0.9,
				"/help": 0.9,
				"/changelog": 0.7,
				"/contact": 0.6,
				"/login": 0.6,
				"/privacy": 0.3,
				"/terms": 0.3,
				"/cookies": 0.3,
			},
		}),
		sentryTanstackStart({
			org: "pratyaymustafi",
			project: "drawy",
			authToken: process.env.SENTRY_AUTH_TOKEN,
		}),
	],
} as unknown as Parameters<typeof defineConfig>[0]);
