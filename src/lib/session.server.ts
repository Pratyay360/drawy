import * as Sentry from "@sentry/tanstackstart-react";
import {
    deleteCookie,
    getCookie,
    getRequestProtocol,
    setCookie,
} from "@tanstack/react-start/server";
import { eq } from "drizzle-orm";

import { getEnv } from "#/lib/cloudflare";
import { getDb } from "#/lib/db";
import { appUsers } from "#/lib/db/schema";

import type { CurrentUser } from "./session";
import {
    getSessionCookieName,
    hashSessionPassword,
    signSessionToken,
    verifySessionPassword,
    verifySessionToken,
} from "./session-crypto";

const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

function getSessionSecret(): string {
    const secret = getEnv().SESSION_SECRET;
    if (!secret) throw new Error("SESSION_SECRET is not set");
    return secret;
}

/** The Worker has no NODE_ENV; the request itself says whether TLS is on. */
function isSecureRequest(): boolean {
    return getRequestProtocol() === "https";
}

function cookieOptions() {
    return {
        httpOnly: true,
        secure: isSecureRequest(),
        sameSite: "lax" as const,
        path: "/",
        maxAge: SESSION_MAX_AGE,
    };
}

async function signSession(username: string): Promise<string> {
    return signSessionToken({ username }, getSessionSecret(), SESSION_MAX_AGE);
}

async function verifySession(signed: string) {
    return verifySessionToken(signed, getSessionSecret());
}

async function hashPassword(password: string): Promise<string> {
    return hashSessionPassword(password);
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
    return verifySessionPassword(password, storedHash);
}

function validateCredentials(username: string): void {
    if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
        throw new Error("Username can only contain letters, numbers, underscores, and hyphens.");
    }
}

async function loadCurrentUser(): Promise<CurrentUser | null> {
    const raw = getCookie(getSessionCookieName());
    if (!raw) {
        Sentry.setUser(null);
        return null;
    }

    const session = await verifySession(raw);
    const username = session?.username;
    if (!username) {
        Sentry.setUser(null);
        return null;
    }

    try {
        const [user] = await getDb()
            .select({ username: appUsers.username })
            .from(appUsers)
            .where(eq(appUsers.username, username))
            .limit(1);

        if (!user) {
            Sentry.setUser(null);
            return null;
        }
        // Keep Sentry's user context in sync with the authenticated session so
        // Agent Tracing conversations can attribute AI spans to this user.
        Sentry.setUser({ username: user.username });
        return { username: user.username };
    } catch (err) {
        // A database outage must not crash beforeLoad: the visitor is treated
        // as signed out instead.
        console.error("[session] loadCurrentUser failed:", (err as Error).message);
        Sentry.setUser(null);
        return null;
    }
}

export async function resolveCurrentUserServer(): Promise<CurrentUser | null> {
    return loadCurrentUser();
}

export async function signInServer(username: string, password: string): Promise<CurrentUser> {
    validateCredentials(username);

    const [user] = await getDb()
        .select({
            username: appUsers.username,
            passwordHash: appUsers.passwordHash,
        })
        .from(appUsers)
        .where(eq(appUsers.username, username))
        .limit(1);

    if (!user) {
        throw new Error("Invalid username or password.");
    }

    const matches = await verifyPassword(password, user.passwordHash);

    if (!matches) {
        throw new Error("Invalid username or password.");
    }

    const token = await signSession(user.username);
    setCookie(getSessionCookieName(), token, cookieOptions());

    return { username: user.username };
}

export async function signUpServer(username: string, password: string): Promise<CurrentUser> {
    validateCredentials(username);

    const [existing] = await getDb()
        .select({ username: appUsers.username })
        .from(appUsers)
        .where(eq(appUsers.username, username))
        .limit(1);

    if (existing) {
        throw new Error("Username already exists.");
    }

    const passwordHash = await hashPassword(password);

    const [created] = await getDb()
        .insert(appUsers)
        .values({
            username,
            passwordHash,
        })
        .returning({ username: appUsers.username });

    if (!created) {
        throw new Error("Failed to create account.");
    }

    const token = await signSession(created.username);
    setCookie(getSessionCookieName(), token, cookieOptions());

    return { username: created.username };
}

export async function logoutServer(): Promise<{ ok: true }> {
    deleteCookie(getSessionCookieName(), {
        path: "/",
        httpOnly: true,
        secure: isSecureRequest(),
        sameSite: "lax",
    });
    return { ok: true };
}