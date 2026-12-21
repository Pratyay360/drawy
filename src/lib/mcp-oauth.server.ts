import { getRequest } from "@tanstack/react-start/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { bytesToBase64Url } from "#/lib/base64";
import { getDb } from "#/lib/db";
import {
	appUsers,
	oauthAuthorizationCodes,
	oauthClients,
	oauthTokens,
} from "#/lib/db/schema";
import type { CurrentUser } from "#/lib/session";
import { getUserFromCookieHeader } from "#/lib/session.server";

export const MCP_OAUTH_SCOPE = "mcp";
export const MCP_OAUTH_SCOPES = [MCP_OAUTH_SCOPE] as const;

const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
const REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;
const AUTH_CODE_TTL_SECONDS = 60 * 5;

const encoder = new TextEncoder();

export function getRequestOrigin(request: Request): string {
	return new URL(request.url).origin;
}

function jsonResponse(
	body: unknown,
	status = 200,
	headers: HeadersInit = {},
): Response {
	const responseHeaders = new Headers(headers);
	responseHeaders.set("content-type", "application/json; charset=utf-8");
	responseHeaders.set("cache-control", "no-store");
	return new Response(JSON.stringify(body), {
		status,
		headers: responseHeaders,
	});
}

function oauthError(
	status: number,
	error: string,
	description?: string,
): Response {
	const response = jsonResponse(
		{
			error,
			...(description ? { error_description: description } : {}),
		},
		status,
	);
	response.headers.set("pragma", "no-cache");
	return response;
}

function methodNotAllowed(allowed: string): Response {
	return jsonResponse(
		{ error: "invalid_request", error_description: "Method not allowed." },
		405,
		{ allow: allowed },
	);
}

function randomToken(byteLength = 32): string {
	const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
	return bytesToBase64Url(bytes);
}

async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
	return Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}

async function base64UrlSha256(value: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
	return bytesToBase64Url(new Uint8Array(digest));
}

function timingSafeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	}
	return diff === 0;
}

function isLoopbackHost(hostname: string): boolean {
	const host = hostname.toLowerCase();
	return (
		host === "localhost" ||
		host === "127.0.0.1" ||
		host === "::1" ||
		host === "[::1]"
	);
}

function isValidRedirectUri(value: string): boolean {
	if (typeof value !== "string" || value.length === 0 || value.length > 2048) {
		return false;
	}
	try {
		const url = new URL(value);
		if (url.username || url.password || url.hash) return false;
		if (url.protocol === "https:") return true;
		return url.protocol === "http:" && isLoopbackHost(url.hostname);
	} catch {
		return false;
	}
}

/**
 * Tokens are bound to this Drawy origin. `/mcp` and `/api/mcp` are two mounts
 * of the same MCP server, so both normalize to the same canonical resource URI.
 */
function normalizeResource(
	raw: string | null | undefined,
	origin: string,
): string | null {
	if (raw == null || raw.trim() === "") return origin;
	try {
		const url = new URL(raw);
		if (url.username || url.password || url.hash) return null;
		if (url.protocol !== "http:" && url.protocol !== "https:") return null;
		if (url.origin !== origin) return null;
		const pathname = url.pathname.replace(/\/+$/, "") || "/";
		if (pathname !== "/" && pathname !== "/mcp" && pathname !== "/api/mcp") {
			return null;
		}
		return origin;
	} catch {
		return null;
	}
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function htmlResponse(title: string, message: string, status = 400): Response {
	const body = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — Drawy</title>
</head>
<body style="font-family: system-ui, sans-serif; max-width: 36rem; margin: 4rem auto; padding: 0 1.5rem; line-height: 1.5;">
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(message)}</p>
</body>
</html>`;
	return new Response(body, {
		status,
		headers: {
			"content-type": "text/html; charset=utf-8",
			"cache-control": "no-store",
		},
	});
}

function redirectResponse(location: string, status = 302): Response {
	return new Response(null, {
		status,
		headers: {
			location,
			"cache-control": "no-store",
		},
	});
}

export function buildProtectedResourceMetadata(origin: string) {
	return {
		resource: origin,
		authorization_servers: [origin],
		scopes_supported: [...MCP_OAUTH_SCOPES],
		bearer_methods_supported: ["header"],
	};
}

export function buildAuthorizationServerMetadata(origin: string) {
	return {
		issuer: origin,
		authorization_endpoint: `${origin}/oauth/authorize`,
		token_endpoint: `${origin}/oauth/token`,
		registration_endpoint: `${origin}/oauth/register`,
		response_types_supported: ["code"],
		grant_types_supported: ["authorization_code", "refresh_token"],
		token_endpoint_auth_methods_supported: ["none"],
		code_challenge_methods_supported: ["S256"],
		scopes_supported: [...MCP_OAUTH_SCOPES],
		authorization_response_iss_parameter_supported: true,
	};
}

export async function handleWellKnownRequest(
	request: Request,
): Promise<Response> {
	if (request.method !== "GET") return methodNotAllowed("GET");
	const origin = getRequestOrigin(request);
	const pathname = new URL(request.url).pathname.replace(/\/+$/, "") || "/";

	if (
		pathname === "/.well-known/oauth-protected-resource" ||
		pathname === "/.well-known/oauth-protected-resource/mcp" ||
		pathname === "/.well-known/oauth-protected-resource/api/mcp"
	) {
		return jsonResponse(buildProtectedResourceMetadata(origin), 200, {
			"cache-control": "public, max-age=300",
		});
	}

	if (
		pathname === "/.well-known/oauth-authorization-server" ||
		pathname === "/.well-known/openid-configuration"
	) {
		return jsonResponse(buildAuthorizationServerMetadata(origin), 200, {
			"cache-control": "public, max-age=300",
		});
	}

	return oauthError(404, "not_found", "Unknown metadata endpoint.");
}

const registrationSchema = z
	.object({
		client_name: z.string().max(120).optional(),
		redirect_uris: z.array(z.string().min(1).max(2048)).min(1).max(10),
		grant_types: z.array(z.string().min(1).max(64)).optional(),
		response_types: z.array(z.string().min(1).max(64)).optional(),
		token_endpoint_auth_method: z.string().min(1).max(64).optional(),
	})
	.passthrough();

export async function handleOAuthRegisterRequest(
	request: Request,
): Promise<Response> {
	if (request.method !== "POST") return methodNotAllowed("POST");

	let payload: unknown;
	try {
		payload = await request.json();
	} catch {
		return oauthError(400, "invalid_client_metadata", "Body must be JSON.");
	}

	const parsed = registrationSchema.safeParse(payload);
	if (!parsed.success) {
		return oauthError(
			400,
			"invalid_client_metadata",
			parsed.error.issues[0]?.message ?? "Invalid client metadata.",
		);
	}

	const data = parsed.data;
	const redirectUris = Array.from(new Set(data.redirect_uris));
	if (!redirectUris.every(isValidRedirectUri)) {
		return oauthError(
			400,
			"invalid_redirect_uri",
			"redirect_uris must contain https URLs or loopback http URLs without fragments.",
		);
	}

	const tokenEndpointAuthMethod = data.token_endpoint_auth_method ?? "none";
	if (tokenEndpointAuthMethod !== "none") {
		return oauthError(
			400,
			"invalid_client_metadata",
			'Only public clients using PKCE (token_endpoint_auth_method "none") are supported.',
		);
	}

	const responseTypes = Array.from(new Set(data.response_types ?? ["code"]));
	if (responseTypes.length !== 1 || responseTypes[0] !== "code") {
		return oauthError(
			400,
			"invalid_client_metadata",
			"Only the authorization_code response type is supported.",
		);
	}

	const supportedGrantTypes = new Set(["authorization_code", "refresh_token"]);
	const grantTypes = Array.from(
		new Set(data.grant_types ?? ["authorization_code", "refresh_token"]),
	);
	if (
		!grantTypes.includes("authorization_code") ||
		grantTypes.some((grantType) => !supportedGrantTypes.has(grantType))
	) {
		return oauthError(
			400,
			"invalid_client_metadata",
			"grant_types must include authorization_code and may include refresh_token.",
		);
	}

	const clientId = `drawy_${randomToken(18)}`;
	const clientName = data.client_name?.trim() || "MCP client";
	const issuedAt = Date.now();

	await getDb()
		.insert(oauthClients)
		.values({
			id: clientId,
			name: clientName,
			redirectUris,
			createdAt: new Date(issuedAt),
		});

	return jsonResponse(
		{
			client_id: clientId,
			client_id_issued_at: Math.floor(issuedAt / 1000),
			client_name: clientName,
			redirect_uris: redirectUris,
			grant_types: grantTypes,
			response_types: responseTypes,
			token_endpoint_auth_method: "none",
		},
		201,
	);
}

async function findClient(clientId: string) {
	const [client] = await getDb()
		.select({
			id: oauthClients.id,
			name: oauthClients.name,
			redirectUris: oauthClients.redirectUris,
		})
		.from(oauthClients)
		.where(eq(oauthClients.id, clientId))
		.limit(1);
	return client ?? null;
}

interface TokenParams {
	[key: string]: string;
}

async function readTokenParams(request: Request): Promise<TokenParams | null> {
	const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
	try {
		if (contentType.includes("application/json")) {
			const data: unknown = await request.json();
			if (!data || typeof data !== "object" || Array.isArray(data)) {
				return null;
			}
			const params: TokenParams = {};
			for (const [key, value] of Object.entries(data)) {
				if (typeof value === "string") params[key] = value;
			}
			return params;
		}
		if (
			contentType === "" ||
			contentType.includes("application/x-www-form-urlencoded")
		) {
			const body = await request.text();
			const searchParams = new URLSearchParams(body);
			const params: TokenParams = {};
			for (const [key, value] of searchParams) params[key] = value;
			return params;
		}
		return null;
	} catch {
		return null;
	}
}

async function issueTokens(options: {
	clientId: string;
	username: string;
	scope: string;
	resource: string;
}) {
	const accessToken = randomToken(32);
	const refreshToken = randomToken(32);
	const now = Date.now();
	const accessExpiresAt = new Date(now + ACCESS_TOKEN_TTL_SECONDS * 1000);
	const refreshExpiresAt = new Date(now + REFRESH_TOKEN_TTL_SECONDS * 1000);

	const [accessTokenHash, refreshTokenHash] = await Promise.all([
		sha256Hex(accessToken),
		sha256Hex(refreshToken),
	]);

	await getDb()
		.insert(oauthTokens)
		.values([
			{
				tokenHash: accessTokenHash,
				kind: "access",
				clientId: options.clientId,
				username: options.username,
				scope: options.scope,
				resource: options.resource,
				expiresAt: accessExpiresAt,
				createdAt: new Date(now),
			},
			{
				tokenHash: refreshTokenHash,
				kind: "refresh",
				clientId: options.clientId,
				username: options.username,
				scope: options.scope,
				resource: options.resource,
				expiresAt: refreshExpiresAt,
				createdAt: new Date(now),
			},
		]);

	return {
		access_token: accessToken,
		refresh_token: refreshToken,
		token_type: "Bearer",
		expires_in: ACCESS_TOKEN_TTL_SECONDS,
		scope: options.scope,
	};
}

async function verifyPkce(
	verifier: string,
	expectedChallenge: string,
): Promise<boolean> {
	if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false;
	const actualChallenge = await base64UrlSha256(verifier);
	return timingSafeEqual(actualChallenge, expectedChallenge);
}

export async function handleOAuthTokenRequest(
	request: Request,
): Promise<Response> {
	if (request.method !== "POST") return methodNotAllowed("POST");

	const params = await readTokenParams(request);
	if (!params) {
		return oauthError(400, "invalid_request", "Invalid token request body.");
	}

	const grantType = params.grant_type;
	if (!grantType) {
		return oauthError(400, "invalid_request", "grant_type is required.");
	}

	const clientId = params.client_id;
	if (!clientId) {
		return oauthError(400, "invalid_request", "client_id is required.");
	}

	const client = await findClient(clientId);
	if (!client) {
		return oauthError(400, "invalid_client", "Unknown client_id.");
	}

	const origin = getRequestOrigin(request);

	if (grantType === "authorization_code") {
		const code = params.code;
		const redirectUri = params.redirect_uri;
		const codeVerifier = params.code_verifier;
		if (!code || !redirectUri || !codeVerifier) {
			return oauthError(
				400,
				"invalid_request",
				"code, redirect_uri and code_verifier are required.",
			);
		}

		const codeHash = await sha256Hex(code);
		const [storedCode] = await getDb()
			.select()
			.from(oauthAuthorizationCodes)
			.where(eq(oauthAuthorizationCodes.codeHash, codeHash))
			.limit(1);

		if (
			!storedCode ||
			storedCode.expiresAt.getTime() <= Date.now() ||
			storedCode.clientId !== clientId ||
			storedCode.redirectUri !== redirectUri
		) {
			return oauthError(
				400,
				"invalid_grant",
				"Authorization code is invalid, expired or does not match this client.",
			);
		}

		if (!(await verifyPkce(codeVerifier, storedCode.codeChallenge))) {
			return oauthError(400, "invalid_grant", "PKCE verification failed.");
		}

		const resource = normalizeResource(params.resource, origin);
		if (!resource) {
			return oauthError(
				400,
				"invalid_target",
				"The resource parameter must identify this Drawy MCP server.",
			);
		}
		if (
			params.resource != null &&
			params.resource !== "" &&
			resource !== storedCode.resource
		) {
			return oauthError(
				400,
				"invalid_grant",
				"The resource does not match the authorization request.",
			);
		}

		await getDb()
			.delete(oauthAuthorizationCodes)
			.where(eq(oauthAuthorizationCodes.codeHash, codeHash));

		const tokens = await issueTokens({
			clientId,
			username: storedCode.username,
			scope: storedCode.scope,
			resource: storedCode.resource,
		});
		return jsonResponse(tokens, 200, { pragma: "no-cache" });
	}

	if (grantType === "refresh_token") {
		const refreshToken = params.refresh_token;
		if (!refreshToken) {
			return oauthError(400, "invalid_request", "refresh_token is required.");
		}

		const refreshTokenHash = await sha256Hex(refreshToken);
		const [storedToken] = await getDb()
			.select()
			.from(oauthTokens)
			.where(
				and(
					eq(oauthTokens.tokenHash, refreshTokenHash),
					eq(oauthTokens.kind, "refresh"),
				),
			)
			.limit(1);

		if (
			!storedToken ||
			storedToken.clientId !== clientId ||
			storedToken.revokedAt !== null ||
			storedToken.expiresAt.getTime() <= Date.now()
		) {
			if (storedToken?.revokedAt) {
				// A rotated refresh token was replayed: revoke every token issued
				// to this client for this user.
				await getDb()
					.update(oauthTokens)
					.set({ revokedAt: new Date() })
					.where(
						and(
							eq(oauthTokens.clientId, storedToken.clientId),
							eq(oauthTokens.username, storedToken.username),
							isNull(oauthTokens.revokedAt),
						),
					);
			}
			return oauthError(
				400,
				"invalid_grant",
				"Refresh token is invalid, expired or revoked.",
			);
		}

		const requestedResource = normalizeResource(params.resource, origin);
		if (!requestedResource) {
			return oauthError(
				400,
				"invalid_target",
				"The resource parameter must identify this Drawy MCP server.",
			);
		}
		if (
			params.resource != null &&
			params.resource !== "" &&
			requestedResource !== storedToken.resource
		) {
			return oauthError(
				400,
				"invalid_grant",
				"The resource does not match the original grant.",
			);
		}

		const revoked = await getDb()
			.update(oauthTokens)
			.set({ revokedAt: new Date() })
			.where(
				and(
					eq(oauthTokens.tokenHash, refreshTokenHash),
					isNull(oauthTokens.revokedAt),
				),
			)
			.returning({ tokenHash: oauthTokens.tokenHash });

		if (revoked.length === 0) {
			return oauthError(
				400,
				"invalid_grant",
				"Refresh token was already used.",
			);
		}

		const tokens = await issueTokens({
			clientId,
			username: storedToken.username,
			scope: storedToken.scope,
			resource: storedToken.resource,
		});
		return jsonResponse(tokens, 200, { pragma: "no-cache" });
	}

	return oauthError(
		400,
		"unsupported_grant_type",
		"Only authorization_code and refresh_token grants are supported.",
	);
}

export interface AuthorizeParams {
	clientId: string;
	redirectUri: string;
	scope: string;
	resource: string;
	state: string | null;
	codeChallenge: string;
}

export type AuthorizeValidationResult =
	| {
			ok: true;
			client: { id: string; name: string };
			params: AuthorizeParams;
	  }
	| {
			ok: false;
			kind: "hard";
			status: number;
			error: string;
			description: string;
	  }
	| {
			ok: false;
			kind: "redirect";
			redirectUrl: string;
			error: string;
			description: string;
	  };

function buildAuthorizationRedirect(
	origin: string,
	redirectUri: string,
	fields: {
		code?: string;
		error?: string;
		errorDescription?: string;
		state: string | null;
	},
): string {
	const url = new URL(redirectUri);
	if (fields.code) url.searchParams.set("code", fields.code);
	if (fields.error) url.searchParams.set("error", fields.error);
	if (fields.errorDescription) {
		url.searchParams.set("error_description", fields.errorDescription);
	}
	if (fields.state !== null) url.searchParams.set("state", fields.state);
	url.searchParams.set("iss", origin);
	return url.toString();
}

export async function validateAuthorizationParams(
	origin: string,
	params: URLSearchParams,
): Promise<AuthorizeValidationResult> {
	const clientId = params.get("client_id");
	if (!clientId) {
		return {
			ok: false,
			kind: "hard",
			status: 400,
			error: "invalid_request",
			description: "client_id is required.",
		};
	}

	const client = await findClient(clientId);
	if (!client) {
		return {
			ok: false,
			kind: "hard",
			status: 400,
			error: "invalid_client",
			description: "Unknown client_id.",
		};
	}

	const redirectUri = params.get("redirect_uri");
	if (!redirectUri || !client.redirectUris.includes(redirectUri)) {
		return {
			ok: false,
			kind: "hard",
			status: 400,
			error: "invalid_request",
			description:
				"redirect_uri is missing or is not registered for this client.",
		};
	}

	const state = params.get("state");
	if (state !== null && state.length > 2048) {
		return {
			ok: false,
			kind: "hard",
			status: 400,
			error: "invalid_request",
			description: "state is too long.",
		};
	}

	const redirectError = (
		error: string,
		description: string,
	): AuthorizeValidationResult => ({
		ok: false,
		kind: "redirect",
		redirectUrl: buildAuthorizationRedirect(origin, redirectUri, {
			error,
			errorDescription: description,
			state,
		}),
		error,
		description,
	});

	if (params.get("response_type") !== "code") {
		return redirectError(
			"unsupported_response_type",
			"Only response_type=code is supported.",
		);
	}

	const codeChallenge = params.get("code_challenge");
	const codeChallengeMethod = params.get("code_challenge_method");
	if (!codeChallenge || !/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)) {
		return redirectError("invalid_request", "code_challenge is required.");
	}
	if (codeChallengeMethod !== "S256") {
		return redirectError(
			"invalid_request",
			"code_challenge_method must be S256.",
		);
	}

	const rawScope = params.get("scope");
	const scopes =
		rawScope && rawScope.trim()
			? Array.from(new Set(rawScope.trim().split(/\s+/)))
			: [...MCP_OAUTH_SCOPES];
	if (
		scopes.length === 0 ||
		scopes.some(
			(scope) => !(MCP_OAUTH_SCOPES as readonly string[]).includes(scope),
		)
	) {
		return redirectError(
			"invalid_scope",
			`Supported scopes: ${MCP_OAUTH_SCOPES.join(", ")}.`,
		);
	}

	const resource = normalizeResource(params.get("resource"), origin);
	if (!resource) {
		return redirectError(
			"invalid_target",
			"The resource parameter must identify this Drawy MCP server.",
		);
	}

	return {
		ok: true,
		client: { id: client.id, name: client.name },
		params: {
			clientId: client.id,
			redirectUri,
			scope: scopes.join(" "),
			resource,
			state,
			codeChallenge,
		},
	};
}

export async function handleOAuthAuthorizeGet(
	request: Request,
): Promise<Response> {
	const url = new URL(request.url);
	const origin = url.origin;
	const validation = await validateAuthorizationParams(
		origin,
		url.searchParams,
	);

	if (!validation.ok) {
		if (validation.kind === "redirect") {
			return redirectResponse(validation.redirectUrl);
		}
		return htmlResponse(
			"Authorization request rejected",
			validation.description,
			validation.status,
		);
	}

	const user = await getUserFromCookieHeader(request.headers.get("cookie"));
	if (!user) {
		const next = `${url.pathname}${url.search}`;
		return redirectResponse(`/login?next=${encodeURIComponent(next)}`);
	}

	return redirectResponse(`/oauth/consent${url.search}`);
}

export async function handleOAuthAuthorizePost(
	request: Request,
): Promise<Response> {
	const url = new URL(request.url);
	const origin = url.origin;

	const originHeader = request.headers.get("origin");
	if (originHeader && originHeader !== origin) {
		return htmlResponse(
			"Authorization request rejected",
			"Cross-origin requests are not allowed.",
			403,
		);
	}
	const fetchSite = request.headers.get("sec-fetch-site");
	if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
		return htmlResponse(
			"Authorization request rejected",
			"Cross-origin requests are not allowed.",
			403,
		);
	}

	let formData: FormData;
	try {
		formData = await request.formData();
	} catch {
		return htmlResponse(
			"Authorization request rejected",
			"Expected a form submission.",
			400,
		);
	}

	const decision = formData.get("decision");
	if (decision !== "approve" && decision !== "deny") {
		return htmlResponse(
			"Authorization request rejected",
			"Missing or invalid decision.",
			400,
		);
	}

	const params = new URLSearchParams();
	for (const [key, value] of formData.entries()) {
		if (key === "decision") continue;
		if (typeof value === "string") params.append(key, value);
	}

	const validation = await validateAuthorizationParams(origin, params);
	if (!validation.ok) {
		if (validation.kind === "redirect") {
			return redirectResponse(validation.redirectUrl);
		}
		return htmlResponse(
			"Authorization request rejected",
			validation.description,
			validation.status,
		);
	}

	const user = await getUserFromCookieHeader(request.headers.get("cookie"));
	if (!user) {
		const next = `/oauth/authorize?${params.toString()}`;
		return redirectResponse(`/login?next=${encodeURIComponent(next)}`);
	}

	if (decision === "deny") {
		return redirectResponse(
			buildAuthorizationRedirect(origin, validation.params.redirectUri, {
				error: "access_denied",
				errorDescription: "The user denied the authorization request.",
				state: validation.params.state,
			}),
		);
	}

	const code = randomToken(32);
	const codeHash = await sha256Hex(code);
	await getDb()
		.insert(oauthAuthorizationCodes)
		.values({
			codeHash,
			clientId: validation.params.clientId,
			username: user.username,
			redirectUri: validation.params.redirectUri,
			codeChallenge: validation.params.codeChallenge,
			scope: validation.params.scope,
			resource: validation.params.resource,
			expiresAt: new Date(Date.now() + AUTH_CODE_TTL_SECONDS * 1000),
		});

	return redirectResponse(
		buildAuthorizationRedirect(origin, validation.params.redirectUri, {
			code,
			state: validation.params.state,
		}),
	);
}

export interface ConsentDetails {
	kind: "consent";
	clientName: string;
	redirectHost: string;
	username: string;
	scope: string;
	resource: string;
	params: Record<string, string>;
}

export type ConsentRequestState =
	| ConsentDetails
	| { kind: "unauthenticated" }
	| { kind: "redirect"; redirectUrl: string }
	| { kind: "error"; message: string };

export async function getConsentDetails(
	request: Request,
	search: string,
): Promise<ConsentRequestState> {
	const origin = getRequestOrigin(request);
	const params = new URLSearchParams(
		search.startsWith("?") ? search.slice(1) : search,
	);
	const validation = await validateAuthorizationParams(origin, params);
	if (!validation.ok) {
		if (validation.kind === "redirect") {
			return { kind: "redirect", redirectUrl: validation.redirectUrl };
		}
		return { kind: "error", message: validation.description };
	}

	const user = await getUserFromCookieHeader(request.headers.get("cookie"));
	if (!user) return { kind: "unauthenticated" };

	const redirect = new URL(validation.params.redirectUri);
	return {
		kind: "consent",
		clientName: validation.client.name,
		redirectHost: redirect.host,
		username: user.username,
		scope: validation.params.scope,
		resource: validation.params.resource,
		params: Object.fromEntries(params.entries()),
	};
}

export async function getConsentDetailsForCurrentRequest(
	search: string,
): Promise<ConsentRequestState> {
	return getConsentDetails(getRequest(), search);
}

async function loadUserFromBearerToken(
	token: string,
	origin: string,
): Promise<CurrentUser | null> {
	if (!token) return null;
	const tokenHash = await sha256Hex(token);
	const [row] = await getDb()
		.select()
		.from(oauthTokens)
		.where(
			and(
				eq(oauthTokens.tokenHash, tokenHash),
				eq(oauthTokens.kind, "access"),
				isNull(oauthTokens.revokedAt),
			),
		)
		.limit(1);

	if (!row) return null;
	if (row.expiresAt.getTime() <= Date.now()) return null;
	if (row.resource !== origin) return null;

	const [user] = await getDb()
		.select({ username: appUsers.username })
		.from(appUsers)
		.where(eq(appUsers.username, row.username))
		.limit(1);
	return user ? { username: user.username } : null;
}

/**
 * Authenticates an MCP HTTP request with either an OAuth bearer access token
 * or the legacy Drawy session cookie.
 */
export async function authenticateMcpRequest(
	request: Request,
): Promise<CurrentUser | null> {
	const authorization = request.headers.get("authorization");
	if (authorization !== null) {
		const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
		if (!match) return null;
		return loadUserFromBearerToken(match[1], getRequestOrigin(request));
	}
	return getUserFromCookieHeader(request.headers.get("cookie"));
}

export function unauthorizedMcpResponse(
	request: Request,
	options: { invalidToken?: boolean } = {},
): Response {
	const origin = getRequestOrigin(request);
	const metadataUrl = `${origin}/.well-known/oauth-protected-resource`;
	const challengeParts = [
		options.invalidToken ? 'error="invalid_token"' : null,
		`resource_metadata="${metadataUrl}"`,
		`scope="${MCP_OAUTH_SCOPE}"`,
	].filter((part): part is string => part !== null);
	const response = jsonResponse(
		{
			error: options.invalidToken ? "invalid_token" : "unauthorized",
			error_description: options.invalidToken
				? "The access token is invalid or expired."
				: "Authentication is required.",
		},
		401,
	);
	response.headers.set(
		"www-authenticate",
		`Bearer ${challengeParts.join(", ")}`,
	);
	return response;
}
