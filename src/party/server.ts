import { DurableObject } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as Y from "yjs";

import { canvases } from "#/lib/db/schema";
import { parseSessionCookie, verifySessionToken } from "#/lib/session-crypto";

import { MESSAGE_AWARENESS, MESSAGE_QUERY_AWARENESS } from "./protocol";
import { SINGLETON_ROOM_ID } from "./room-id";
import type { RoomsEnv } from "./rooms";

/**
 * One Durable Object instance per canvas id, addressed with
 * `env.Main.get(env.Main.idFromName(canvasId))`.
 *
 * The object holds ephemeral state: awareness/presence lives in memory, and the
 * latest scene snapshot is cached only to resync reconnecting peers. Durable
 * canvas data lives in D1 and is persisted through the app's oRPC layer.
 */
export type Env = RoomsEnv & {
    Main: DurableObjectNamespace<EditorServer>;
    DB: D1Database;
    SESSION_SECRET: string;
};

interface SocketState {
    /** Awareness client ids this socket is responsible for. */
    controlled: Set<number>;
}

type CachedScene = { elements: unknown; files?: unknown };

function parseCanvasId(request: Request): string | null {
    const match = /\/parties\/main\/([^/]+)\/?$/.exec(new URL(request.url).pathname);
    if (!match) return null;
    try {
        return decodeURIComponent(match[1]);
    } catch {
        return null;
    }
}

function parseSharedWith(raw: unknown): string[] {
    if (!raw || typeof raw !== "object") return [];
    const shared = (raw as { sharedWith?: unknown }).sharedWith;
    if (!Array.isArray(shared)) return [];
    return shared.filter((value): value is string => typeof value === "string");
}

export class EditorServer extends DurableObject<Env> {
    private awareness: awarenessProtocol.Awareness | null = null;
    private readonly sockets = new Map<WebSocket, SocketState>();
    private lastScene: CachedScene | null = null;

    private ensureAwareness(): awarenessProtocol.Awareness {
        if (this.awareness) return this.awareness;

        const doc = new Y.Doc({ gc: true });
        const awareness = new awarenessProtocol.Awareness(doc);
        // The server is not a participant; it only relays other people.
        awareness.setLocalState(null);

        awareness.on("update", this.handleAwarenessUpdate);

        // `Awareness` keeps the document alive; the room does not sync it.
        this.awareness = awareness;
        return awareness;
    }

    private handleAwarenessUpdate = (
        { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
        origin: unknown,
    ) => {
        const sender = origin instanceof WebSocket ? origin : null;
        const changed = [...added, ...updated, ...removed];
        if (changed.length === 0) return;

        if (sender) {
            const state = this.sockets.get(sender);
            if (state) {
                for (const id of added) state.controlled.add(id);
                for (const id of removed) state.controlled.delete(id);
            }
        }

        const awareness = this.awareness;
        if (!awareness) return;
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(
            encoder,
            awarenessProtocol.encodeAwarenessUpdate(awareness, changed),
        );
        this.broadcast(encoding.toUint8Array(encoder), sender);
    };

    async fetch(request: Request): Promise<Response> {
        if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
            return new Response("Expected WebSocket upgrade", { status: 426 });
        }

        const canvasId = parseCanvasId(request);
        if (!canvasId) {
            return new Response("Canvas not found", { status: 404 });
        }

        const authorized = await this.canAccessCanvas(request, canvasId);
        if (!authorized) {
            return new Response("Forbidden", { status: 403 });
        }

        const awareness = this.ensureAwareness();
        const pair = new WebSocketPair();
        const client = pair[0];
        const server = pair[1];

        server.accept();
        this.sockets.set(server, { controlled: new Set() });

        server.addEventListener("message", (event) => {
            this.handleMessage(server, event.data);
        });
        server.addEventListener("close", () => this.dropSocket(server));
        server.addEventListener("error", () => this.dropSocket(server));

        // Share the presence states we already know about so a new joiner sees
        // cursors immediately instead of waiting for the next movement.
        try {
            const states = Array.from(awareness.getStates().keys());
            if (states.length > 0) {
                const encoder = encoding.createEncoder();
                encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
                encoding.writeVarUint8Array(
                    encoder,
                    awarenessProtocol.encodeAwarenessUpdate(awareness, states),
                );
                server.send(encoding.toUint8Array(encoder));
            }

            if (this.lastScene) {
                server.send(JSON.stringify({ type: "scene", payload: this.lastScene }));
            }
        } catch {
            // A socket that closes during the handshake is cleaned up by the
            // close listener.
        }

        void this.reportOccupancy();

        return new Response(null, { status: 101, webSocket: client });
    }

    private handleMessage(socket: WebSocket, data: unknown) {
        if (typeof data === "string") {
            this.handleTextMessage(socket, data);
            return;
        }
        if (data instanceof ArrayBuffer) {
            this.handleBinaryMessage(socket, new Uint8Array(data));
            return;
        }
        if (ArrayBuffer.isView(data)) {
            this.handleBinaryMessage(
                socket,
                new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
            );
            return;
        }
        if (typeof Blob !== "undefined" && data instanceof Blob) {
            void data.arrayBuffer().then((buffer) => {
                this.handleBinaryMessage(socket, new Uint8Array(buffer));
            });
        }
    }

    private handleBinaryMessage(socket: WebSocket, bytes: Uint8Array) {
        const awareness = this.ensureAwareness();

        let messageType: number;
        try {
            const decoder = decoding.createDecoder(bytes);
            messageType = decoding.readVarUint(decoder);

            if (messageType === MESSAGE_AWARENESS) {
                const update = decoding.readVarUint8Array(decoder);
                // The origin lets the awareness "update" listener relay the
                // change without echoing it back to its author.
                awarenessProtocol.applyAwarenessUpdate(awareness, update, socket);
                return;
            }

            if (messageType === MESSAGE_QUERY_AWARENESS) {
                const states = Array.from(awareness.getStates().keys());
                if (states.length === 0) return;
                const encoder = encoding.createEncoder();
                encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
                encoding.writeVarUint8Array(
                    encoder,
                    awarenessProtocol.encodeAwarenessUpdate(awareness, states),
                );
                socket.send(encoding.toUint8Array(encoder));
            }
        } catch {
            // A truncated or unknown frame is dropped instead of closing the
            // room for everyone else.
        }
    }

    private handleTextMessage(socket: WebSocket, raw: string) {
        let message: { type?: unknown; payload?: unknown };
        try {
            message = JSON.parse(raw) as { type?: unknown; payload?: unknown };
        } catch {
            return;
        }

        if (message.type === "scene") {
            const payload = message.payload;
            if (payload && typeof payload === "object") {
                this.lastScene = payload as CachedScene;
            }
            this.broadcast(raw, socket);
            return;
        }

        if (message.type === "saved") {
            this.broadcast(raw, socket);
        }
    }

    private broadcast(message: string | Uint8Array, exclude?: WebSocket | null) {
        for (const socket of this.sockets.keys()) {
            if (socket === exclude) continue;
            try {
                socket.send(message);
            } catch {
                this.dropSocket(socket);
            }
        }
    }

    private dropSocket(socket: WebSocket) {
        const state = this.sockets.get(socket);
        if (!state) return;
        this.sockets.delete(socket);

        try {
            socket.close();
        } catch {
            // Already closed.
        }

        if (this.awareness && state.controlled.size > 0) {
            // Removing with a null origin broadcasts the departure to the
            // people who are still here.
            awarenessProtocol.removeAwarenessStates(
                this.awareness,
                Array.from(state.controlled),
                null,
            );
        }

        void this.reportOccupancy();
    }

    private async canAccessCanvas(request: Request, canvasId: string): Promise<boolean> {
        try {
            const db = drizzle(this.env.DB);
            const [row] = await db
                .select({
                    userId: canvases.userId,
                    appState: canvases.appState,
                    isPublic: canvases.isPublic,
                })
                .from(canvases)
                .where(eq(canvases.id, canvasId))
                .limit(1);

            if (!row) return false;
            if (row.isPublic === true) return true;

            const cookie = parseSessionCookie(request.headers.get("Cookie"));
            if (!cookie) return false;

            const session = await verifySessionToken(cookie, this.env.SESSION_SECRET);
            const username = session?.username;
            if (!username) return false;

            if (row.userId === username) return true;
            return parseSharedWith(row.appState).includes(username);
        } catch {
            return false;
        }
    }

    /** Publish this room's connection count to the occupancy singleton so the
     * drawing list can show live presence without opening every room. */
    private async reportOccupancy() {
        try {
            const rooms = this.env.Rooms.get(this.env.Rooms.idFromName(SINGLETON_ROOM_ID));
            await rooms.fetch("https://occupancy.internal/", {
                method: "POST",
                body: JSON.stringify({
                    room: this.ctx.id.name ?? "unknown",
                    count: this.sockets.size,
                }),
            });
        } catch {
            // Reporting occupancy is best effort; a failure here is not worth
            // interrupting the session for.
        }
    }
}