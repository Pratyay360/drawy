import { createFileRoute } from "@tanstack/react-router";
import { handleWellKnownRequest } from "#/lib/mcp-oauth.server";

export const Route = createFileRoute("/.well-known/$")({
	server: {
		handlers: {
			GET: ({ request }) => handleWellKnownRequest(request),
		},
	},
});
