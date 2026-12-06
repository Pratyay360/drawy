import { DurableObject } from "cloudflare:workers";

/** Rooms with no reported occupancy for this long stop appearing in the
 * list, so a crashed editor can't leave a phantom count behind. */
const STALE_ROOM_MS = 5 * 60 * 1000;

type RoomReport = { room: string; count: number; at: number };

export class OccupancyServer extends DurableObject {
	private rooms = new Map<string, RoomReport>();

	override async fetch(request: Request): Promise<Response> {
		if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
			const pair = new WebSocketPair();
			const [client, server] = [pair[0], pair[1]];
			this.ctx.acceptWebSocket(server, ["rooms"]);
			server.send(
				JSON.stringify({ type: "rooms", rooms: this.getOccupancies() }),
			);
			return new Response(null, { status: 101, webSocket: client });
		}

		if (request.method !== "POST") {
			return Response.json({ error: "Method not allowed" }, { status: 405 });
		}

		try {
			const { room, count } = (await request.json()) as {
				room?: string;
				count?: number;
			};
			if (typeof room !== "string" || typeof count !== "number") {
				return Response.json({ error: "Invalid payload" }, { status: 400 });
			}
			if (count > 0) {
				this.rooms.set(room, { room, count, at: Date.now() });
			} else {
				this.rooms.delete(room);
			}
			this.broadcast(
				JSON.stringify({ type: "rooms", rooms: this.getOccupancies() }),
			);
			return Response.json({ ok: true });
		} catch {
			return Response.json({ error: "Invalid JSON" }, { status: 400 });
		}
	}

	override webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
		if (typeof message !== "string") return;
		try {
			const data = JSON.parse(message) as { type?: string };
			if (data.type === "rooms-request") {
				ws.send(
					JSON.stringify({ type: "rooms", rooms: this.getOccupancies() }),
				);
			} else if (data.type === "canvas-list-changed") {
				this.broadcast(message, ws);
			}
		} catch {
			// ignore malformed frames
		}
	}

	private broadcast(message: string, exclude?: WebSocket) {
		for (const ws of this.ctx.getWebSockets("rooms")) {
			if (ws === exclude) continue;
			try {
				ws.send(message);
			} catch {
				// Dead sockets are cleaned up by the runtime.
			}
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
