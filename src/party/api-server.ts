import { DurableObject } from "cloudflare:workers";
import { onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import type { CurrentUser } from "#/lib/session";
import router from "#/orpc/router";

/** Plain, structured-cloneable shapes: Workers RPC can carry these between
 * the Worker and the Durable Object without trying to serialize a Request or
 * Response (which own streams). */
export interface ApiRpcRequest {
	method: string;
	url: string;
	headers: [string, string][];
	body?: ArrayBuffer;
	user?: CurrentUser;
}

export interface ApiRpcResponse {
	status: number;
	headers: [string, string][];
	body?: ArrayBuffer;
}

/** The oRPC backend lives in this Durable Object. The Worker resolves the
 * session and forwards the request here over RPC, so all procedures — and
 * their database/bucket access — run in one place. */
export class ApiServer extends DurableObject {
	private readonly handler = new RPCHandler(router, {
		interceptors: [
			onError((error) => {
				const failure = error as {
					message?: string;
					cause?: { code?: string; message?: string };
				};
				const cause = failure.cause;
				console.error(
					"[rpc] request failed:",
					failure.message ?? "unknown error",
					cause
						? `(${cause.code ?? "unknown"}: ${cause.message ?? "no detail"})`
						: "",
				);
			}),
		],
	});

	async handleRpc(input: ApiRpcRequest): Promise<ApiRpcResponse> {
		const hasBody =
			input.body !== undefined &&
			input.method !== "GET" &&
			input.method !== "HEAD";

		const request = new Request(input.url, {
			method: input.method,
			headers: input.headers,
			body: hasBody ? input.body : undefined,
			// @ts-expect-error undici requires duplex for streaming request bodies
			duplex: "half",
		});

		const { response } = await this.handler.handle(request, {
			prefix: "/api/rpc",
			context: { request: { headers: request.headers }, user: input.user },
		});

		if (!response) return { status: 404, headers: [] };
		return {
			status: response.status,
			headers: [...response.headers.entries()],
			body: await response.arrayBuffer(),
		};
	}
}
