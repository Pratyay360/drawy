import { DurableObject } from "cloudflare:workers";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import type { OccupancyServer } from "./occupancy-server";
import { SINGLETON_ROOM_ID } from "./room-id";

const messageSync = 0;
const messageAwareness = 1;
const messageQueryAwareness = 3;

export type EditorEnv = {
	Main: DurableObjectNamespace<EditorServer>;
	Rooms: DurableObjectNamespace<OccupancyServer>;
};

type RoomTag = "scene" | "presence";

interface Client {
	controlledStates: Set<number>;
}

function toBytes(
	data: ArrayBuffer | ArrayBufferView | Blob,
): Promise<Uint8Array> {
	if (typeof Blob !== "undefined" && data instanceof Blob) {
		return data.arrayBuffer().then((buffer) => new Uint8Array(buffer));
	}
	if (data instanceof ArrayBuffer) return Promise.resolve(new Uint8Array(data));
	const view = data as ArrayBufferView;
	return Promise.resolve(
		new Uint8Array(view.buffer, view.byteOffset, view.byteLength),
	);
}

function isTruncatedUpdate(error: unknown): boolean {
	return (
		error instanceof Error && error.message.includes("Unexpected end of array")
	);
}

/** One Durable Object per canvas. `scene` sockets carry JSON scene/save
 * events; `presence` sockets carry the Yjs awareness protocol. The Y.Doc is
 * deliberately in-memory: canvas content is persisted to D1 by the app. */
export class EditorServer extends DurableObject<EditorEnv> {
	private doc: Y.Doc | null = null;
	private awareness: awarenessProtocol.Awareness | null = null;
	private clients = new Map<WebSocket, Client>();
	private lastScene: string | null = null;
	private roomName = "";

	override async fetch(request: Request): Promise<Response> {
		if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
			return new Response("Expected a WebSocket upgrade", { status: 400 });
		}

		const url = new URL(request.url);
		const tag: RoomTag =
			url.searchParams.get("kind") === "presence" ? "presence" : "scene";
		this.roomName = url.searchParams.get("room") ?? "";
		const pair = new WebSocketPair();
		const [client, server] = [pair[0], pair[1]];
		this.ctx.acceptWebSocket(server, [tag]);
		this.ensureDoc();

		this.clients.set(server, { controlledStates: new Set() });

		if (tag === "scene" && this.lastScene) {
			safeSend(server, this.lastScene);
		}
		if (tag === "presence") {
			this.sendHandshake(server);
		}

		void this.reportOccupancy();
		return new Response(null, { status: 101, webSocket: client });
	}

	override async webSocketMessage(
		ws: WebSocket,
		message: string | ArrayBuffer,
	) {
		// Hibernation can recreate this DO in a fresh isolate for an existing
		// socket: fetch() never re-runs, so rebuild in-memory state instead of
		// dropping every message (which silently killed presence in prod).
		this.ensureConnection(ws);

		if (typeof message === "string") {
			try {
				const data = JSON.parse(message) as { type?: string };
				if (data.type === "scene") this.lastScene = message;
				if (data.type === "scene" || data.type === "saved") {
					this.broadcastToTag("scene", message, ws);
				}
			} catch {
				// ignore malformed JSON
			}
			return;
		}

		try {
			this.handleYjsMessage(ws, await toBytes(message));
		} catch (error) {
			if (!isTruncatedUpdate(error)) throw error;
		}
	}

	override webSocketClose(ws: WebSocket) {
		this.removeClient(ws);
	}

	override webSocketError(ws: WebSocket) {
		this.removeClient(ws);
	}

	private removeClient(ws: WebSocket) {
		const client = this.clients.get(ws);
		if (client) {
			this.clients.delete(ws);
			if (this.awareness && client.controlledStates.size > 0) {
				awarenessProtocol.removeAwarenessStates(
					this.awareness,
					[...client.controlledStates],
					null,
				);
			}
		}
		// After a hibernation wake the in-memory map is empty even though a
		// socket closed; still refresh occupancy for the remaining sockets.
		if (!this.roomName) this.roomName = this.ctx.id.name ?? "";
		void this.reportOccupancy();
	}

	/** Rebuild per-socket/room state when a hibernated socket wakes a fresh
	 * DO isolate where fetch() (and thus clients/doc) never re-ran. */
	private ensureConnection(ws: WebSocket): Client {
		const existing = this.clients.get(ws);
		if (existing) return existing;
		this.ensureDoc();
		if (!this.roomName) this.roomName = this.ctx.id.name ?? "";
		const client: Client = { controlledStates: new Set<number>() };
		this.clients.set(ws, client);
		return client;
	}

	/** Publish this room's presence count to the occupancy singleton so
	 * canvases the user is not editing can still show live presence. */
	private async reportOccupancy() {
		const room = this.roomName || this.ctx.id.name || "";
		if (!room) return;
		try {
			const rooms = this.env.Rooms.getByName(SINGLETON_ROOM_ID);
			await rooms.fetch(
				new Request("https://occupancy.local/", {
					method: "POST",
					body: JSON.stringify({
						room,
						count: this.ctx.getWebSockets("presence").length,
					}),
				}),
			);
		} catch {
			// Best effort: never break a session over a presence report.
		}
	}

	private sendHandshake(ws: WebSocket) {
		const { doc, awareness } = this;
		if (!doc || !awareness) return;

		const syncEncoder = encoding.createEncoder();
		encoding.writeVarUint(syncEncoder, messageSync);
		syncProtocol.writeSyncStep1(syncEncoder, doc);
		safeSend(ws, encoding.toUint8Array(syncEncoder));

		const states = [...awareness.getStates().keys()];
		if (states.length === 0) return;
		const awarenessEncoder = encoding.createEncoder();
		encoding.writeVarUint(awarenessEncoder, messageAwareness);
		encoding.writeVarUint8Array(
			awarenessEncoder,
			awarenessProtocol.encodeAwarenessUpdate(awareness, states),
		);
		safeSend(ws, encoding.toUint8Array(awarenessEncoder));
	}

	private broadcastToTag(
		tag: RoomTag,
		message: string | Uint8Array,
		exclude?: WebSocket,
	) {
		for (const ws of this.ctx.getWebSockets(tag)) {
			if (ws === exclude) continue;
			safeSend(ws, message);
		}
	}

	private ensureDoc() {
		if (this.doc && this.awareness) return;

		const doc = new Y.Doc({ gc: true });
		const awareness = new awarenessProtocol.Awareness(doc);
		awareness.setLocalState(null);

		awareness.on(
			"update",
			(
				{
					added,
					updated,
					removed,
				}: { added: number[]; updated: number[]; removed: number[] },
				origin: unknown,
			) => {
				const sender = origin as WebSocket | null;
				const client = sender ? this.clients.get(sender) : undefined;
				if (client) {
					for (const id of added) client.controlledStates.add(id);
					for (const id of removed) client.controlledStates.delete(id);
				}
				const changed = [...added, ...updated, ...removed];
				const encoder = encoding.createEncoder();
				encoding.writeVarUint(encoder, messageAwareness);
				encoding.writeVarUint8Array(
					encoder,
					awarenessProtocol.encodeAwarenessUpdate(awareness, changed),
				);
				this.broadcastToTag(
					"presence",
					encoding.toUint8Array(encoder),
					sender ?? undefined,
				);
			},
		);

		doc.on("update", (update: Uint8Array, origin: unknown) => {
			const encoder = encoding.createEncoder();
			encoding.writeVarUint(encoder, messageSync);
			syncProtocol.writeUpdate(encoder, update);
			this.broadcastToTag(
				"presence",
				encoding.toUint8Array(encoder),
				origin as WebSocket | undefined,
			);
		});

		this.doc = doc;
		this.awareness = awareness;
	}

	private handleYjsMessage(sender: WebSocket, bytes: Uint8Array) {
		const { doc, awareness } = this;
		if (!doc || !awareness) return;

		const decoder = decoding.createDecoder(bytes);
		const encoder = encoding.createEncoder();
		const messageType = decoding.readVarUint(decoder);

		switch (messageType) {
			case messageSync: {
				encoding.writeVarUint(encoder, messageSync);
				syncProtocol.readSyncMessage(decoder, encoder, doc, sender);
				if (encoding.length(encoder) > 1) {
					safeSend(sender, encoding.toUint8Array(encoder));
				}
				break;
			}
			case messageAwareness: {
				awarenessProtocol.applyAwarenessUpdate(
					awareness,
					decoding.readVarUint8Array(decoder),
					sender,
				);
				break;
			}
			case messageQueryAwareness: {
				const states = [...awareness.getStates().keys()];
				if (states.length === 0) break;
				encoding.writeVarUint(encoder, messageAwareness);
				encoding.writeVarUint8Array(
					encoder,
					awarenessProtocol.encodeAwarenessUpdate(awareness, states),
				);
				safeSend(sender, encoding.toUint8Array(encoder));
				break;
			}
		}
	}
}

function safeSend(ws: WebSocket, message: string | Uint8Array) {
	try {
		ws.send(message);
	} catch {
		// Dead sockets are cleaned up by the runtime.
	}
}
