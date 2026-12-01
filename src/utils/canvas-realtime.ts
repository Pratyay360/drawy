import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as Y from "yjs";

import { MESSAGE_AWARENESS, MESSAGE_QUERY_AWARENESS } from "../party/protocol";
import { SINGLETON_ROOM_ID } from "../party/room-id";

/**
 * Where the Durable Object rooms live. Unset (or empty) means the rooms are in
 * this same worker, so the app's own origin is used.
 *
 * The variable is still called VITE_PARTYKIT_URL for backwards compatibility
 * with existing deployments; PartyKit itself is no longer involved.
 */
const REALTIME_HOST = import.meta.env.VITE_PARTYKIT_URL;

const RECONNECT_MAX_MS = 10_000;
const ROOMS_RECONNECT_MS = 3_000;
const SCENE_DEBOUNCE_MS = 250;
/** Origin marker for updates we apply from the network, so they are not
 * echoed straight back to the room. */
const REMOTE_ORIGIN = "remote";

function realtimeUrl(path: string): string | null {
    if (typeof window === "undefined" || typeof WebSocket === "undefined") return null;

    const host = REALTIME_HOST || window.location.host;
    if (!host) return null;

    // Accept both a bare host ("drawy.example.com") and a full origin
    // ("https://drawy.example.com"), which is what deployments tend to set.
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(host)) {
        let base: URL;
        try {
            base = new URL(host);
        } catch {
            return null;
        }
        const scheme = base.protocol === "https:" ? "wss:" : "ws:";
        const basePath = base.pathname.replace(/\/$/, "");
        return `${scheme}//${base.host}${basePath}${path}`;
    }

    const scheme = window.location.protocol === "https:" ? "wss" : "ws";
    return `${scheme}://${host.replace(/\/$/, "")}${path}`;
}

function readScenePayload(payload: unknown): ScenePayload | null {
    if (!payload || typeof payload !== "object") return null;
    const scene = payload as { elements?: unknown; files?: unknown };
    if (!Array.isArray(scene.elements)) return null;
    return {
        elements: scene.elements as ScenePayload["elements"],
        files:
            scene.files && typeof scene.files === "object"
                ? (scene.files as BinaryFiles)
                : undefined,
    };
}

function pickPresenceColor(): string {
    return `hsl(${Math.floor(Math.random() * 360)}, 100%, 70%)`;
}

function encodeAwarenessFrame(awareness: awarenessProtocol.Awareness, ids: number[]): Uint8Array {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(awareness, ids));
    return encoding.toUint8Array(encoder);
}

function encodeQueryFrame(): Uint8Array {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_QUERY_AWARENESS);
    return encoding.toUint8Array(encoder);
}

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
        if (!existing || (r.version ?? 0) >= (existing.version ?? 0)) byId.set(r.id, r);
    }
    return [...byId.values()];
}

type SceneCb = (payload: ScenePayload) => void;
type SavedCb = () => void;
type PresenceCb = (count: number) => void;

/**
 * A canvas room connection over a single native WebSocket.
 *
 * Frames follow `src/party/protocol.ts`: binary frames carry Yjs awareness
 * (presence + cursors), text frames carry Excalidraw scene events. The Yjs
 * document itself is not synced — Excalidraw is bound through the scene
 * messages — so awareness is the only Yjs feature on the wire.
 */
export class CanvasRealtime {
    private socket: WebSocket | null = null;
    private roomsSocket: WebSocket | null = null;
    private ydoc: Y.Doc | null = null;
    private awareness: awarenessProtocol.Awareness | null = null;

    private sceneCbs = new Set<SceneCb>();
    private savedCbs = new Set<SavedCb>();
    private presenceCbs = new Set<PresenceCb>();

    private lastRooms: Record<string, number> = {};
    private sceneTimer: ReturnType<typeof setTimeout> | null = null;
    private pendingScene: ScenePayload | null = null;
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private roomsReconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private reconnectAttempt = 0;
    private closed = false;

    private readonly presenceColor = pickPresenceColor();

    constructor(
        private readonly canvasId: string,
        private readonly username: string = "Anonymous",
    ) {}

    connect() {
        if (this.closed || this.socket) return;
        this.ensureAwareness();
        this.openSocket();
        this.openRoomsSocket();
    }

    getAwareness() {
        return this.awareness ?? undefined;
    }

    isConnected(): boolean {
        return this.socket?.readyState === WebSocket.OPEN;
    }

    private ensureAwareness() {
        if (this.awareness) return this.awareness;

        const ydoc = new Y.Doc();
        const awareness = new awarenessProtocol.Awareness(ydoc);
        awareness.setLocalStateField("user", {
            name: this.username,
            color: this.presenceColor,
        });

        awareness.on("update", this.handleAwarenessUpdate);
        awareness.on("change", this.handleAwarenessChange);

        this.ydoc = ydoc;
        this.awareness = awareness;
        return awareness;
    }

    private handleAwarenessUpdate = (
        { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
        origin: unknown,
    ) => {
        const changed = [...added, ...updated, ...removed];
        if (changed.length === 0) return;
        // Anything we applied from the network is already known to the room.
        if (origin === REMOTE_ORIGIN) return;
        const awareness = this.awareness;
        if (!awareness) return;
        this.send(encodeAwarenessFrame(awareness, changed));
    };

    private handleAwarenessChange = () => {
        const awareness = this.awareness;
        if (!awareness) return;
        const count = awareness.getStates().size;
        for (const cb of this.presenceCbs) cb(count);
    };

    private openSocket() {
        if (this.closed) return;
        const url = realtimeUrl(`/parties/main/${encodeURIComponent(this.canvasId)}`);
        if (!url) return;

        const socket = new WebSocket(url);
        socket.binaryType = "arraybuffer";
        this.socket = socket;

        socket.addEventListener("open", () => {
            this.reconnectAttempt = 0;
            // Ask for the presence states the room already knows about, then
            // announce ourselves so the others can draw our cursor.
            this.send(encodeQueryFrame());
            const awareness = this.awareness;
            if (awareness) {
                this.send(encodeAwarenessFrame(awareness, [awareness.clientID]));
            }
        });

        socket.addEventListener("message", (event) => {
            this.handleMessage(event.data);
        });

        socket.addEventListener("close", () => {
            if (this.socket !== socket) return;
            this.socket = null;
            this.dropRemotePresence();
            this.scheduleReconnect();
        });

        socket.addEventListener("error", () => {
            try {
                socket.close();
            } catch {
                // Already closed.
            }
        });
    }

    private scheduleReconnect() {
        if (this.closed || this.reconnectTimer) return;
        const delay =
            Math.min(1_000 * 2 ** this.reconnectAttempt, RECONNECT_MAX_MS) + Math.random() * 250;
        this.reconnectAttempt += 1;
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.openSocket();
        }, delay);
    }

    /** Forget peers that were only known through the dropped connection, so a
     * disconnect doesn't leave their cursors frozen on screen. */
    private dropRemotePresence() {
        const awareness = this.awareness;
        if (!awareness) return;
        const remoteIds = Array.from(awareness.getStates().keys()).filter(
            (id) => id !== awareness.clientID,
        );
        if (remoteIds.length > 0) {
            awarenessProtocol.removeAwarenessStates(awareness, remoteIds, REMOTE_ORIGIN);
        }
    }

    private handleMessage(data: unknown) {
        if (typeof data === "string") {
            this.handleTextMessage(data);
            return;
        }
        if (data instanceof ArrayBuffer) {
            this.handleBinaryMessage(new Uint8Array(data));
            return;
        }
        if (typeof Blob !== "undefined" && data instanceof Blob) {
            void data.arrayBuffer().then((buffer) => {
                this.handleBinaryMessage(new Uint8Array(buffer));
            });
        }
    }

    private handleBinaryMessage(bytes: Uint8Array) {
        const awareness = this.awareness;
        if (!awareness) return;
        try {
            const decoder = decoding.createDecoder(bytes);
            if (decoding.readVarUint(decoder) === MESSAGE_AWARENESS) {
                awarenessProtocol.applyAwarenessUpdate(
                    awareness,
                    decoding.readVarUint8Array(decoder),
                    REMOTE_ORIGIN,
                );
            }
        } catch {
            // A malformed frame is dropped rather than tearing down the room.
        }
    }

    private handleTextMessage(raw: string) {
        let message: { type?: unknown; payload?: unknown; rooms?: unknown };
        try {
            message = JSON.parse(raw) as {
                type?: unknown;
                payload?: unknown;
                rooms?: unknown;
            };
        } catch {
            return;
        }

        if (message.type === "scene") {
            const payload = readScenePayload(message.payload);
            if (payload) for (const cb of this.sceneCbs) cb(payload);
            return;
        }
        if (message.type === "saved") {
            for (const cb of this.savedCbs) cb();
        }
    }

    private send(message: string | Uint8Array) {
        const socket = this.socket;
        if (!socket || socket.readyState !== WebSocket.OPEN) return;
        socket.send(message);
    }

    private openRoomsSocket() {
        if (this.closed || this.roomsSocket) return;
        const url = realtimeUrl(`/parties/rooms/${SINGLETON_ROOM_ID}`);
        if (!url) return;

        const socket = new WebSocket(url);
        this.roomsSocket = socket;

        socket.addEventListener("message", (event) => {
            if (typeof event.data !== "string") return;
            try {
                const data = JSON.parse(event.data) as {
                    type?: unknown;
                    rooms?: Record<string, number>;
                };
                if (data.type !== "rooms" || !data.rooms) return;
                this.lastRooms = data.rooms;
                const selfStates = this.awareness?.getStates().size ?? 0;
                if (selfStates <= 1) {
                    const count = data.rooms[this.canvasId] ?? 0;
                    for (const cb of this.presenceCbs) cb(count);
                }
            } catch {
                // Ignore malformed occupancy frames.
            }
        });

        socket.addEventListener("close", () => {
            if (this.roomsSocket !== socket) return;
            this.roomsSocket = null;
            if (this.closed || this.roomsReconnectTimer) return;
            this.roomsReconnectTimer = setTimeout(() => {
                this.roomsReconnectTimer = null;
                this.openRoomsSocket();
            }, ROOMS_RECONNECT_MS);
        });

        socket.addEventListener("error", () => {
            try {
                socket.close();
            } catch {
                // Already closed.
            }
        });
    }

    broadcastScene(elements: readonly ExcalidrawElement[], files?: BinaryFiles) {
        if (!this.socket) return;
        this.pendingScene = {
            elements,
            files: files && Object.keys(files).length > 0 ? files : undefined,
        };
        if (this.sceneTimer) return;
        this.sceneTimer = setTimeout(() => {
            this.sceneTimer = null;
            const payload = this.pendingScene;
            this.pendingScene = null;
            if (payload) this.send(JSON.stringify({ type: "scene", payload }));
        }, SCENE_DEBOUNCE_MS);
    }

    broadcastSaved() {
        this.send(JSON.stringify({ type: "saved", payload: {} }));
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
        const awareness = this.awareness;
        const count = awareness?.getStates().size;
        if (count !== undefined && count > 0) cb(count);
        else if (Object.keys(this.lastRooms).length > 0) cb(this.lastRooms[this.canvasId] ?? 0);
        return () => this.presenceCbs.delete(cb);
    }

    disconnect() {
        this.closed = true;

        if (this.sceneTimer) {
            clearTimeout(this.sceneTimer);
            this.sceneTimer = null;
        }
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        if (this.roomsReconnectTimer) {
            clearTimeout(this.roomsReconnectTimer);
            this.roomsReconnectTimer = null;
        }

        const socket = this.socket;
        this.socket = null;
        if (socket) {
            try {
                socket.close();
            } catch {
                // Already closed.
            }
        }

        const roomsSocket = this.roomsSocket;
        this.roomsSocket = null;
        if (roomsSocket) {
            try {
                roomsSocket.close();
            } catch {
                // Already closed.
            }
        }

        const awareness = this.awareness;
        if (awareness) {
            awareness.off("update", this.handleAwarenessUpdate);
            awareness.off("change", this.handleAwarenessChange);
            try {
                awareness.setLocalState(null);
            } catch {
                // The document may already be destroyed.
            }
        }

        this.awareness = null;
        this.ydoc?.destroy();
        this.ydoc = null;

        this.pendingScene = null;
        this.sceneCbs.clear();
        this.savedCbs.clear();
        this.presenceCbs.clear();
    }
}

let globalSocket: WebSocket | null = null;
let globalReconnectTimer: ReturnType<typeof setTimeout> | null = null;
const globalListeners = new Set<() => void>();
const pendingGlobalMessages: string[] = [];

/** Shared occupancy-room connection used by the drawing list. */
function ensureGlobalSocket(): WebSocket | null {
    if (typeof window === "undefined" || typeof WebSocket === "undefined") return null;
    if (
        globalSocket &&
        (globalSocket.readyState === WebSocket.OPEN ||
            globalSocket.readyState === WebSocket.CONNECTING)
    ) {
        return globalSocket;
    }

    const url = realtimeUrl(`/parties/rooms/${SINGLETON_ROOM_ID}`);
    if (!url) return null;

    const socket = new WebSocket(url);
    socket.addEventListener("message", (event) => {
        if (typeof event.data !== "string") return;
        try {
            const data = JSON.parse(event.data) as { type?: unknown };
            if (data.type === "canvas-list-changed") {
                for (const fn of globalListeners) fn();
            }
        } catch {
            // Ignore malformed frames.
        }
    });
    socket.addEventListener("open", () => {
        for (
            let next = pendingGlobalMessages.shift();
            next !== undefined;
            next = pendingGlobalMessages.shift()
        ) {
            socket.send(next);
        }
    });
    socket.addEventListener("close", () => {
        if (globalSocket === socket) globalSocket = null;
        if (globalReconnectTimer || globalListeners.size === 0) return;
        globalReconnectTimer = setTimeout(() => {
            globalReconnectTimer = null;
            ensureGlobalSocket();
        }, ROOMS_RECONNECT_MS);
    });

    globalSocket = socket;
    return socket;
}

export function publishCanvasListChanged() {
    const socket = ensureGlobalSocket();
    const message = JSON.stringify({ type: "canvas-list-changed" });
    if (socket?.readyState === WebSocket.OPEN) socket.send(message);
    else pendingGlobalMessages.push(message);
}

export function subscribeCanvasListChanged(cb: () => void): () => void {
    ensureGlobalSocket();
    globalListeners.add(cb);
    return () => globalListeners.delete(cb);
}