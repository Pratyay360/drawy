import { createFileRoute } from "@tanstack/react-router";
import {
	handleOAuthAuthorizeGet,
	handleOAuthAuthorizePost,
} from "#/lib/mcp-oauth.server";

export const Route = createFileRoute("/oauth/authorize")({
	server: {
		handlers: {
			GET: ({ request }) => handleOAuthAuthorizeGet(request),
			POST: ({ request }) => handleOAuthAuthorizePost(request),
		},
	},
});
