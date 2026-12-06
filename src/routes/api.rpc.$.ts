import "#/polyfill";

import { createFileRoute } from "@tanstack/react-router";
import { getEnv } from "#/lib/cloudflare";
import { getCurrentUser } from "#/lib/session";
import type { ApiServer } from "#/party/api-server";

async function handle({ request }: { request: Request }) {
	// The Worker owns authentication (the session lives in request cookies);
	// the Durable Object owns the oRPC router and all of its procedures.
	const user = await getCurrentUser();
	const body =
		request.method === "GET" || request.method === "HEAD"
			? undefined
			: await request.arrayBuffer();

	const { Api } = getEnv() as ReturnType<typeof getEnv> & {
		Api: DurableObjectNamespace<ApiServer>;
	};
	const result = await Api.getByName("api").handleRpc({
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
