import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	ScriptOnce,
	Scripts,
} from "@tanstack/react-router";
import { type ComponentType, type ReactNode, useEffect, useState } from "react";
import {
	jsonLd,
	ORGANIZATION_JSON_LD,
	SITE_DESCRIPTION,
	SITE_NAME,
	socialMeta,
	WEBSITE_JSON_LD,
} from "#/lib/site";
import { AppThemeProvider } from "../components/app-theme-provider";
import { GlobalDialogs } from "../components/global-dialogs";
import { NotFoundPage } from "../components/not-found-page";
import { WebMCPTools } from "../integrations/webmcp/webmcp-tools";
import "../styles.css";

const themeScript = `(function(){try{var n=localStorage.getItem("drawy-theme");var names=["butter","neutral","matcha","stone","y2k","gothic"];if(!n||names.indexOf(n)<0){n="butter";}var darkOnly={gothic:1};var p=localStorage.getItem("drawy-theme-mode")||"system";var m;if(darkOnly[n]){m="dark";}else if(p==="light"||p==="dark"){m=p;}else{m=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}var r=document.documentElement;r.classList.toggle("dark",m==="dark");r.dataset.theme=m;r.dataset.appTheme=n;r.style.colorScheme=m;}catch(e){}})();`;

interface MyRouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
	head: () => ({
		meta: [
			{
				charSet: "utf-8",
			},
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1",
			},
			{
				name: "theme-color",
				content: "#fdfbe4",
				media: "(prefers-color-scheme: light)",
			},
			{
				name: "theme-color",
				content: "#131107",
				media: "(prefers-color-scheme: dark)",
			},
			...socialMeta({
				title: SITE_NAME,
				description: SITE_DESCRIPTION,
				path: "/",
			}),
		],
		scripts: [jsonLd(WEBSITE_JSON_LD), jsonLd(ORGANIZATION_JSON_LD)],
		links: [
			{
				rel: "preconnect",
				href: "https://fonts.googleapis.com",
			},
			{
				rel: "preconnect",
				href: "https://fonts.gstatic.com",
				crossOrigin: "anonymous",
			},
			{
				rel: "stylesheet",
				href: "https://fonts.googleapis.com/css2?family=Fustat:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Manufacturing+Consent&family=Outfit:wght@400;500;600;700&family=Sarina&display=swap",
			},
			{
				rel: "preconnect",
				href: "https://www.googletagmanager.com",
				crossOrigin: "anonymous",
			},
			{
				rel: "dns-prefetch",
				href: "https://www.clarity.ms",
			},
			{ rel: "icon", href: "/favicon.ico", sizes: "32x32" },
			{
				rel: "icon",
				href: "/icon-192.png",
				type: "image/png",
				sizes: "192x192",
			},
			{
				rel: "icon",
				href: "/icon-512.png",
				type: "image/png",
				sizes: "512x512",
			},
			{
				rel: "apple-touch-icon",
				href: "/apple-touch-icon.png",
				sizes: "180x180",
			},
			{ rel: "manifest", href: "/site.webmanifest" },
		],
	}),
	shellComponent: RootDocument,
	notFoundComponent: RootNotFound,
});

function RootNotFound() {
	return <NotFoundPage />;
}

async function loadDevtools() {
	const [dt, routerDt, queryDt, appDt] = await Promise.all([
		import("@tanstack/react-devtools"),
		import("@tanstack/react-router-devtools"),
		import("../integrations/tanstack-query/devtools"),
		import("../integrations/devtools/app-events-panel"),
	]);
	return () => (
		<dt.TanStackDevtools
			config={{ position: "bottom-right" }}
			plugins={[
				{
					name: "Tanstack Router",
					render: <routerDt.TanStackRouterDevtoolsPanel />,
				},
				queryDt.default,
				{
					name: "App Events",
					render: <appDt.AppEventsPanel />,
				},
			]}
		/>
	);
}

function RootDocument({ children }: { children: ReactNode }) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<ScriptOnce>{themeScript}</ScriptOnce>
				<ScriptOnce>{`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());`}</ScriptOnce>
				<script
					async
					src="https://www.googletagmanager.com/gtm.js?id=GTM-T6QPHF34"
				/>
				<HeadContent />
			</head>
			<body>
				<AppThemeProvider>
					{children}
					<GlobalDialogs />
					<WebMCPTools />
				</AppThemeProvider>
				{import.meta.env.DEV ? <DevtoolsLazy /> : null}
				<Scripts />
				{/*<script
                    src="https://analytics.ahrefs.com/analytics.js"
                    data-key="GYIovnnXwTlF25Efzy2rrw"
                    async
                ></script>*/}
			</body>
		</html>
	);
}

function DevtoolsLazy() {
	const [DevtoolsComponent, setDevtoolsComponent] =
		useState<ComponentType | null>(null);

	useEffect(() => {
		void loadDevtools().then((component) => {
			setDevtoolsComponent(() => component);
		});
	}, []);

	if (!DevtoolsComponent) return null;
	return <DevtoolsComponent />;
}
