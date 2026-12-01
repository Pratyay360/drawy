import { DurableObject } from "cloudflare:workers";

import type { RoomsTextMessage } from "./protocol";

/** Rooms with no reported occupancy for this long stop appearing in the
 * list, so a crashed editor object can't leave a phantom count behind. */
const STALE_ROOM_MS = 5 * 60 * 1000;
const INTERNAL_ORIGIN = "https://occupancy.internal";

type RoomReport = { room: string; count: number; at: number };

export type RoomsEnv = {
    Rooms: DurableObjectNamespace<OccupancyServer>;
};

/**
 * Singleton Durable Object (room id "index") that fans out two things:
 * per-canvas occupancy counts, and the "the drawing list changed" ping so
 * every open tab refreshes its sidebar.
 *
 * It is addressed directly:
 *   - `wss://<app>/parties/rooms/index` for subscribers
 *   - `POST https://occupancy.internal/` from an `EditorServer`
 */
export class OccupancyServer extends DurableObject<RoomsEnv> {
    private rooms = new Map<string, RoomReport>();
    private readonly sockets = new Set<WebSocket>();

    async fetch(request: Request): Promise<Response> {
        if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
            return this.acceptWebSocket();
        }
        if (request.method !== "POST") {
            return Response.json({ error: "Method not allowed" }, { status: 405 });
        }
        if (new URL(request.url).origin !== INTERNAL_ORIGIN) {
            return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        return this.reportOccupancy(request);
    }

    private acceptWebSocket(): Response {
        const pair = new WebSocketPair();
        const client = pair[0];
        const server = pair[1];

        server.accept();
        this.sockets.add(server);

        server.addEventListener("message", (event) => {
            if (typeof event.data !== "string") return;
            this.handleMessage(server, event.data);
        });
        server.addEventListener("close", () => this.dropSocket(server));
        server.addEventListener("error", () => this.dropSocket(server));

        try {
            server.send(
                JSON.stringify({
                    type: "rooms",
                    rooms: this.getOccupancies(),
                } satisfies RoomsTextMessage),
            );
        } catch {
            this.dropSocket(server);
        }

        return new Response(null, { status: 101, webSocket: client });
    }

    private handleMessage(sender: WebSocket, raw: string) {
        let message: { type?: unknown };
        try {
            message = JSON.parse(raw) as { type?: unknown };
        } catch {
            return;
        }
        if (message.type === "canvas-list-changed") {
            this.broadcast(raw, sender);
        }
    }

    private async reportOccupancy(request: Request): Promise<Response> {
        let payload: { room?: unknown; count?: unknown };
        try {
            payload = (await request.json()) as { room?: unknown; count?: unknown };
        } catch {
            return Response.json({ error: "Invalid JSON" }, { status: 400 });
        }

        const { room, count } = payload;
        if (typeof room !== "string" || typeof count !== "number") {
            return Response.json({ error: "Invalid payload" }, { status: 400 });
        }

        if (count > 0) {
            this.rooms.set(room, { room, count, at: Date.now() });
        } else {
            this.rooms.delete(room);
        }

        this.broadcast(
            JSON.stringify({
                type: "rooms",
                rooms: this.getOccupancies(),
            } satisfies RoomsTextMessage),
        );

        return Response.json({ ok: true });
    }

    private broadcast(message: string, exclude?: WebSocket) {
        for (const socket of this.sockets) {
            if (socket === exclude) continue;
            try {
                socket.send(message);
            } catch {
                this.dropSocket(socket);
            }
        }
    }

    private dropSocket(socket: WebSocket) {
        if (!this.sockets.delete(socket)) return;
        try {
            socket.close();
        } catch {
            // Already closed.
        }
    }

    private getOccupancies(): Record<string, number> {
        const now = Date.now();
        const result: Record<string, number> = {};
        for (const report of this.rooms.values()) {
            if (now - report.at > STALE_ROOM_MS) {
                this.rooms.delete(report.room);
                continue;
            }
            result[report.room] = report.count;
        }
        return result;
    }
}