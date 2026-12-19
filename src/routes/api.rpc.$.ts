import { exports } from "cloudflare:workers";
import { createFileRoute } from "@tanstack/react-router";
import { getCurrentUser } from "#/lib/session";

async function handle({ request }: { request: Request }) {
	// The Worker owns authentication (the session lives in request cookies);
	// the Durable Object owns the oRPC router and all of its procedures.
	const user = await getCurrentUser();
	const body =
		request.method === "GET" || request.method === "HEAD"
			? undefined
			: await request.arrayBuffer();

	const result = await exports.ApiServer.getByName("api").handleRpc({
		method: request.method,
		url: request.url,
		headers: [...request.headers.entries()],
		body,
		user: user ?? undefined,
	});

	return new Response(result.body, {
		status: result.status,
		headers: result.headers as [string, string][],
	});
}

export const Route = createFileRoute("/api/rpc/$")({
	server: {
		handlers: {
			HEAD: handle,
			GET: handle,
			POST: handle,
			PUT: handle,
			PATCH: handle,
			DELETE: handle,
		},
	},
});
