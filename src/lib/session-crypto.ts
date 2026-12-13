const PBKDF2_ALGORITHM = "pbkdf2-sha256";
const PBKDF2_ITERATIONS = 100000;
const PBKDF2_SALT_BYTES = 16;
const PBKDF2_KEY_BITS = 256;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(value: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(value.length / 2));

  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
  }

  return bytes;
}

function isHex(value: string): boolean {
  return value.length % 2 === 0 && /^[0-9a-f]+$/i.test(value);
}

function constantTimeEquals(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;

  let diff = 0;

  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }

  return diff === 0;
}

async function derivePbkdf2(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(encoder.encode(password)),
    "PBKDF2",
    false,
    ["deriveBits"],
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: toArrayBuffer(salt),
      iterations,
    },
    key,
    PBKDF2_KEY_BITS,
  );

  return new Uint8Array(bits);
}

export async function hashSessionPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(PBKDF2_SALT_BYTES));

  const key = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);

  return [PBKDF2_ALGORITHM, PBKDF2_ITERATIONS, toHex(salt), toHex(key)].join("$");
}

export async function verifySessionPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const [algorithm, iterationsRaw, saltHex, keyHex] = storedHash.split("$");

  if (algorithm !== PBKDF2_ALGORITHM) return false;
  if (!iterationsRaw || !saltHex || !keyHex) return false;

  const iterations = Number(iterationsRaw);

  if (!Number.isSafeInteger(iterations) || iterations < 1000 || iterations > 1000000) {
    return false;
  }

  if (!isHex(saltHex) || !isHex(keyHex)) return false;

  const salt = fromHex(saltHex);
  const expected = fromHex(keyHex);

  if (salt.length !== PBKDF2_SALT_BYTES || expected.length !== PBKDF2_KEY_BITS / 8) {
    return false;
  }

  try {
    const actual = await derivePbkdf2(password, salt, iterations);

    return constantTimeEquals(expected, actual);
  } catch {
    return false;
  }
}

export type SessionPayload = {
  username?: string;
  exp?: number;
};

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return new Uint8Array(bytes).buffer as ArrayBuffer;
}

const SESSION_COOKIE_NAME = "drawy-session";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function getSessionCookieName(): string {
  return SESSION_COOKIE_NAME;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    toArrayBuffer(encoder.encode(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function signBody(body: string, secret: string): Promise<string> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    toArrayBuffer(encoder.encode(body)),
  );

  return toBase64Url(new Uint8Array(signature));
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

  const body = toBase64Url(encoder.encode(JSON.stringify(fullPayload)));

  return `${body}.${await signBody(body, secret)}`;
}

export async function verifySessionToken(
  signed: string,
  secret: string,
): Promise<SessionPayload | null> {
  const parts = signed.split(".");

  if (parts.length !== 2) return null;

  const [body, signature] = parts;

  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(secret),
      toArrayBuffer(fromBase64Url(signature)),
      toArrayBuffer(encoder.encode(body)),
    );

    if (!valid) return null;

    const data = JSON.parse(decoder.decode(fromBase64Url(body))) as SessionPayload;

    if (
      typeof data.exp !== "number" ||
      !Number.isFinite(data.exp) ||
      data.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }

    return data;
  } catch {
    return null;
  }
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
