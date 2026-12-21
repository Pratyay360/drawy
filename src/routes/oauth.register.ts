import { createFileRoute } from "@tanstack/react-router";
import { handleOAuthRegisterRequest } from "#/lib/mcp-oauth.server";

export const Route = createFileRoute("/oauth/register")({
	server: {
		handlers: {
			POST: ({ request }) => handleOAuthRegisterRequest(request),
		},
	},
});
