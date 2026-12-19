import { cloudflare } from "@cloudflare/vite-plugin";
import { sentryTanstackStart } from "@sentry/tanstackstart-react/vite";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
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
	plugins: [
		devtools({
			injectSource: { enabled: true },
			consolePiping: {
				enabled: true,
				levels: ["log", "warn", "error", "info", "debug"],
			},
		}),
		cloudflare({ viteEnvironment: { name: "ssr" } }),
		tanstackStart({
			// Prerendering renders every page in one process, which drifts React's
			// useId counter. The static markup then hydrates against fresh client IDs
			// and throws React #418. Pages are SSR'd at runtime instead.
			prerender: { enabled: false },
		}),
		react(),
		tailwindcss(),
		// Prerender is off, so generate the sitemap from the public routes directly.
		// "/" is left out: it is the authenticated workspace, which redirects to
		// /login when signed out and carries a noindex tag either way.
		sitemap({
			hostname: process.env.VITE_SITE_URL,
			outDir: ".cloudflare/output/v1/workers/default/assets",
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
