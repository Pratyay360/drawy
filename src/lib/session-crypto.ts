import { base64ToBytes, bytesToBase64Url } from "#/lib/base64";

export type SessionPayload = {
	username?: string;
	exp?: number;
};

const SESSION_COOKIE_NAME = "drawy-session";

// New passwords use PBKDF2-SHA256 through WebCrypto so verification works in
// Cloudflare Workers without Node-only crypto APIs.
const PBKDF2_ALGORITHM = "pbkdf2-sha256";
const PBKDF2_ITERATIONS = 210_000;
const PBKDF2_SALT_BYTES = 16;
const PBKDF2_KEY_BITS = 256;

const encoder = new TextEncoder();

export function getSessionCookieName(): string {
	return SESSION_COOKIE_NAME;
}

function toHex(bytes: Uint8Array): string {
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
		"",
	);
}

function isHex(value: string): boolean {
	return value.length % 2 === 0 && /^[0-9a-f]+$/.test(value);
}

function fromHex(value: string): Uint8Array<ArrayBuffer> {
	const bytes = new Uint8Array(new ArrayBuffer(value.length / 2));
	for (let i = 0; i < bytes.length; i++) {
		bytes[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
	}
	return bytes;
}

function constantTimeEquals(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
	return diff === 0;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign", "verify"],
	);
}

async function signBody(body: string, secret: string): Promise<string> {
	const signature = await crypto.subtle.sign(
		"HMAC",
		await hmacKey(secret),
		encoder.encode(body),
	);
	return bytesToBase64Url(new Uint8Array(signature));
}

export async function signSessionToken(
	payload: SessionPayload,
	secret: string,
	maxAgeSeconds: number,
): Promise<string> {
	const fullPayload = {
		...payload,
		exp: Math.floor(Date.now() / 1000) + maxAgeSeconds,
	};
	const body = bytesToBase64Url(encoder.encode(JSON.stringify(fullPayload)));
	return `${body}.${await signBody(body, secret)}`;
}

export async function verifySessionToken(
	signed: string,
	secret: string,
): Promise<SessionPayload | null> {
	const parts = signed.split(".");
	if (parts.length !== 2) return null;
	const [body, signature] = parts;

	let valid = false;
	try {
		valid = await crypto.subtle.verify(
			"HMAC",
			await hmacKey(secret),
			base64ToBytes(signature),
			encoder.encode(body),
		);
	} catch {
		return null;
	}
	if (!valid) return null;

	try {
		const data = JSON.parse(
			new TextDecoder().decode(base64ToBytes(body)),
		) as SessionPayload;
		if (
			typeof data.exp !== "number" ||
			data.exp < Math.floor(Date.now() / 1000)
		) {
			return null;
		}
		return data;
	} catch {
		return null;
	}
}

async function derivePbkdf2(
	password: string,
	salt: Uint8Array<ArrayBuffer>,
	iterations: number,
): Promise<Uint8Array> {
	try {
		const key = await crypto.subtle.importKey(
			"raw",
			encoder.encode(password),
			"PBKDF2",
			false,
			["deriveBits"],
		);
		const bits = await crypto.subtle.deriveBits(
			{ name: "PBKDF2", hash: "SHA-256", salt, iterations },
			key,
			PBKDF2_KEY_BITS,
		);
		return new Uint8Array(bits);
	} catch {
		// Hosted Workers cap WebCrypto PBKDF2 at 100,000 iterations and the
		// limit is not configurable (workerd issue #1346). node:crypto, via
		// nodejs_compat, derives through BoringSSL without that cap.
		const nodeCrypto = await import("node:crypto");
		const derived = nodeCrypto.pbkdf2Sync(
			encoder.encode(password),
			salt,
			iterations,
			PBKDF2_KEY_BITS / 8,
			"sha256",
		);
		return new Uint8Array(
			derived.buffer,
			derived.byteOffset,
			derived.byteLength,
		);
	}
}

export async function hashSessionPassword(password: string): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(PBKDF2_SALT_BYTES));
	const key = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);
	return `${PBKDF2_ALGORITHM}$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(key)}`;
}

async function verifyPbkdf2(
	password: string,
	storedHash: string,
): Promise<boolean | null> {
	const [algorithm, iterationsRaw, saltHex, keyHex] = storedHash.split("$");
	if (algorithm !== PBKDF2_ALGORITHM) return null;
	if (!iterationsRaw || !saltHex || !keyHex) return false;

	const iterations = Number.parseInt(iterationsRaw, 10);
	if (!Number.isFinite(iterations) || iterations < 1000) return false;
	if (!isHex(saltHex) || !isHex(keyHex)) return false;

	try {
		const expected = fromHex(keyHex);
		const actual = await derivePbkdf2(password, fromHex(saltHex), iterations);
		return constantTimeEquals(expected, actual);
	} catch {
		return false;
	}
}

async function verifyLegacyScrypt(
	password: string,
	storedHash: string,
): Promise<boolean | null> {
	const [algorithm, salt, keyHex] = storedHash.split("$");
	if (algorithm !== "scrypt") return null;
	if (!salt || !keyHex || !isHex(keyHex)) return false;

	try {
		const nodeCrypto = await import("node:crypto");
		const scryptSync = nodeCrypto.scryptSync;
		if (typeof scryptSync !== "function") return false;

		const expected = fromHex(keyHex);
		const derived = scryptSync(password, salt, expected.length);
		const actual =
			derived instanceof Uint8Array
				? new Uint8Array(derived.buffer, derived.byteOffset, derived.byteLength)
				: new Uint8Array(0);
		return constantTimeEquals(expected, actual);
	} catch {
		// Legacy scrypt hashes cannot be verified in runtimes without node:crypto.
		return false;
	}
}

export async function verifySessionPassword(
	password: string,
	storedHash: string,
): Promise<boolean> {
	const pbkdf2 = await verifyPbkdf2(password, storedHash);
	if (pbkdf2 !== null) return pbkdf2;

	const legacy = await verifyLegacyScrypt(password, storedHash);
	if (legacy !== null) return legacy;

	return false;
}

export function parseSessionCookie(cookieHeader: string | null): string | null {
	if (!cookieHeader) return null;
	for (const part of cookieHeader.split(";")) {
		const [rawName, ...rest] = part.trim().split("=");
		if (rawName !== SESSION_COOKIE_NAME) continue;
		const value = rest.join("=");
		try {
			return decodeURIComponent(value);
		} catch {
			return value;
		}
	}
	return null;
}
