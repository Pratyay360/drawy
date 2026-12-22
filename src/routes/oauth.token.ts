import { createFileRoute } from "@tanstack/react-router";
import { handleOAuthTokenRequest } from "#/lib/mcp-oauth.server";

export const Route = createFileRoute("/oauth/token")({
  server: {
    handlers: {
      POST: ({ request }) => handleOAuthTokenRequest(request),
    },
  },
});
