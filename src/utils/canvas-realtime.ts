import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { roomUrl, subscribeRoomOccupancies } from "./realtime";

const messageSync = 0;
const messageAwareness = 1;
const messageQueryAwareness = 3;

export interface ScenePayload {
	elements: readonly ExcalidrawElement[];
	files?: BinaryFiles;
}

export function mergeElements(
	local: readonly ExcalidrawElement[],
	remote: readonly ExcalidrawElement[],
): ExcalidrawElement[] {
	if (!remote || remote.length === 0) return [...local];
	const byId = new Map<string, ExcalidrawElement>();
	for (const el of local) byId.set(el.id, el);
	for (const r of remote) {
		const existing = byId.get(r.id);
		if (!existing || (r.version ?? 0) >= (existing.version ?? 0))
			byId.set(r.id, r);
	}
	return [...byId.values()];
}

type SceneCb = (payload: ScenePayload) => void;
type SavedCb = () => void;
type PresenceCb = (count: number) => void;

export class CanvasRealtime {
	private sceneSocket: WebSocket | undefined;
	private ySocket: WebSocket | undefined;
	private ydoc: Y.Doc | undefined;
	private awareness: awarenessProtocol.Awareness | undefined;
	private sceneCbs = new Set<SceneCb>();
	private savedCbs = new Set<SavedCb>();
	private presenceCbs = new Set<PresenceCb>();
	private lastRooms: Record<string, number> = {};
	private sceneTimer: ReturnType<typeof setTimeout> | null = null;
	private pendingScene: ScenePayload | null = null;
	private unsubscribeOccupancy: (() => void) | null = null;
	private teardownAwareness: (() => void) | null = null;
	private readonly presenceColor =
		`hsl(${Math.floor(Math.random() * 360)}, 100%, 70%)`;

	constructor(
		private readonly canvasId: string,
		private readonly username: string = "Anonymous",
	) {}

	connect(): void {
		if (this.sceneSocket || typeof window === "undefined") return;

		const sceneSocket = new WebSocket(roomUrl("main", this.canvasId));
		sceneSocket.onmessage = (event) => {
			if (typeof event.data !== "string") return;
			try {
				const data = JSON.parse(event.data) as {
					type?: string;
					payload?: ScenePayload;
				};
				if (data.type === "scene" && data.payload) {
					for (const cb of this.sceneCbs) cb(data.payload);
				} else if (data.type === "saved") {
					for (const cb of this.savedCbs) cb();
				}
			} catch {
				// ignore malformed frames
			}
		};
		this.sceneSocket = sceneSocket;

		const ydoc = new Y.Doc({ gc: true });
		const awareness = new awarenessProtocol.Awareness(ydoc);
		awareness.setLocalState({
			user: { name: this.username, color: this.presenceColor },
		});

		const onAwarenessUpdate = (
			{
				added,
				updated,
				removed,
			}: { added: number[]; updated: number[]; removed: number[] },
			origin: unknown,
		) => {
			if (origin === "remote") return;
			const changed = [...added, ...updated, ...removed];
			if (changed.length === 0) return;
			const encoder = encoding.createEncoder();
			encoding.writeVarUint(encoder, messageAwareness);
			encoding.writeVarUint8Array(
				encoder,
				awarenessProtocol.encodeAwarenessUpdate(awareness, changed),
			);
			this.sendY(encoding.toUint8Array(encoder));
		};
		awareness.on("update", onAwarenessUpdate);

		const onAwarenessChange = () => {
			const count = awareness.getStates().size;
			for (const cb of this.presenceCbs) cb(count);
		};
		awareness.on("change", onAwarenessChange);
		const initialTimer = setTimeout(onAwarenessChange, 300);

		const ySocket = new WebSocket(roomUrl("main", this.canvasId, "presence"));
		ySocket.binaryType = "arraybuffer";
		ySocket.onmessage = (event) => this.handleYMessage(event.data);
		ySocket.onopen = () => {
			// Introduce ourselves: request the server's state and announce ours.
			const syncEncoder = encoding.createEncoder();
			encoding.writeVarUint(syncEncoder, messageSync);
			syncProtocol.writeSyncStep1(syncEncoder, ydoc);
			this.sendY(encoding.toUint8Array(syncEncoder), ySocket);

			// Announce our awareness state to the server immediately.
			const awarenessEncoder = encoding.createEncoder();
			encoding.writeVarUint(awarenessEncoder, messageAwareness);
			encoding.writeVarUint8Array(
				awarenessEncoder,
				awarenessProtocol.encodeAwarenessUpdate(awareness, [
					awareness.clientID,
				]),
			);
			this.sendY(encoding.toUint8Array(awarenessEncoder), ySocket);

			const queryEncoder = encoding.createEncoder();
			encoding.writeVarUint(queryEncoder, messageQueryAwareness);
			encoding.writeVarUint8Array(
				queryEncoder,
				awarenessProtocol.encodeAwarenessUpdate(awareness, [
					awareness.clientID,
				]),
			);
			this.sendY(encoding.toUint8Array(queryEncoder), ySocket);
		};

		this.ydoc = ydoc;
		this.awareness = awareness;
		this.ySocket = ySocket;
		this.teardownAwareness = () => {
			clearTimeout(initialTimer);
			awareness.off("update", onAwarenessUpdate);
			awareness.off("change", onAwarenessChange);
		};

		this.unsubscribeOccupancy = subscribeRoomOccupancies((rooms) => {
			this.lastRooms = rooms;
			if (awareness.getStates().size <= 1) {
				const count = rooms[this.canvasId] ?? 0;
				for (const cb of this.presenceCbs) cb(count);
			}
		});
	}

	getAwareness(): awarenessProtocol.Awareness | undefined {
		return this.awareness;
	}

	broadcastScene(
		elements: readonly ExcalidrawElement[],
		files?: BinaryFiles,
	): void {
		if (!this.sceneSocket) return;
		this.pendingScene = {
			elements,
			files: files && Object.keys(files).length > 0 ? files : undefined,
		};
		if (this.sceneTimer) return;
		this.sceneTimer = setTimeout(() => {
			this.sceneTimer = null;
			const payload = this.pendingScene;
			this.pendingScene = null;
			if (payload && this.sceneSocket?.readyState === WebSocket.OPEN) {
				this.sceneSocket.send(JSON.stringify({ type: "scene", payload }));
			}
		}, 250);
	}

	broadcastSaved(): void {
		if (this.sceneSocket?.readyState === WebSocket.OPEN) {
			this.sceneSocket.send(JSON.stringify({ type: "saved" }));
		}
	}

	onScene(cb: SceneCb): () => void {
		this.sceneCbs.add(cb);
		return () => this.sceneCbs.delete(cb);
	}

	onSaved(cb: SavedCb): () => void {
		this.savedCbs.add(cb);
		return () => this.savedCbs.delete(cb);
	}

	onPresence(cb: PresenceCb): () => void {
		this.presenceCbs.add(cb);
		const count = this.awareness?.getStates().size;
		if (count !== undefined && count > 0) cb(count);
		else if (Object.keys(this.lastRooms).length > 0)
			cb(this.lastRooms[this.canvasId] ?? 0);
		return () => this.presenceCbs.delete(cb);
	}

	disconnect(): void {
		if (this.sceneTimer) {
			clearTimeout(this.sceneTimer);
			this.sceneTimer = null;
		}
		this.teardownAwareness?.();
		this.teardownAwareness = null;
		this.unsubscribeOccupancy?.();
		this.unsubscribeOccupancy = null;

		this.sceneSocket?.close();
		this.sceneSocket = undefined;
		this.ySocket?.close();
		this.ySocket = undefined;
		this.awareness?.setLocalState(null);
		this.ydoc?.destroy();
		this.awareness = undefined;
		this.ydoc = undefined;

		this.sceneCbs.clear();
		this.savedCbs.clear();
		this.presenceCbs.clear();
	}

	private sendY(message: Uint8Array, socket = this.ySocket): void {
		if (socket?.readyState === WebSocket.OPEN) socket.send(message);
	}

	private handleYMessage(data: unknown): void {
		const doc = this.ydoc;
		const awareness = this.awareness;
		if (!doc || !awareness) return;

		let bytes: Uint8Array;
		if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
		else if (ArrayBuffer.isView(data)) {
			bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
		} else return;

		const decoder = decoding.createDecoder(bytes);
		const encoder = encoding.createEncoder();
		const messageType = decoding.readVarUint(decoder);

		switch (messageType) {
			case messageSync: {
				encoding.writeVarUint(encoder, messageSync);
				syncProtocol.readSyncMessage(decoder, encoder, doc, "remote");
				if (encoding.length(encoder) > 1)
					this.sendY(encoding.toUint8Array(encoder));
				break;
			}
			case messageAwareness: {
				awarenessProtocol.applyAwarenessUpdate(
					awareness,
					decoding.readVarUint8Array(decoder),
					"remote",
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
				this.sendY(encoding.toUint8Array(encoder));
				break;
			}
		}
	}
}
