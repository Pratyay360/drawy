import { SINGLETON_ROOM_ID } from "../party/room-id";

export function roomUrl(party: string, room: string, kind?: string): string {
	const url = new URL(
		`/parties/${party}/${encodeURIComponent(room)}`,
		window.location.href,
	);
	url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
	url.searchParams.set("room", room);
	if (kind) url.searchParams.set("kind", kind);
	return url.toString();
}

type RoomsMessage =
	| { type: "rooms"; rooms: Record<string, number> }
	| { type: "canvas-list-changed" };

let socket: WebSocket | undefined;
const canvasListListeners = new Set<() => void>();
const occupancyListeners = new Set<(rooms: Record<string, number>) => void>();
const pendingMessages: string[] = [];

/** The occupancy singleton is shared by every open canvas view: it carries
 * presence counts for canvases you are not editing and notifications that
 * another device changed the canvas list. */
function ensureRoomsSocket(): WebSocket | null {
	if (typeof window === "undefined") return null;
	if (socket) return socket;

	const ws = new WebSocket(roomUrl("rooms", SINGLETON_ROOM_ID));
	ws.onmessage = (event) => {
		if (typeof event.data !== "string") return;
		try {
			const data = JSON.parse(event.data) as RoomsMessage;
			if (data.type === "rooms" && data.rooms) {
				for (const listener of occupancyListeners) listener(data.rooms);
			} else if (data.type === "canvas-list-changed") {
				for (const listener of canvasListListeners) listener();
			}
		} catch {
			// ignore malformed frames
		}
	};
	ws.onopen = () => {
		ws.send(JSON.stringify({ type: "rooms-request" }));
		for (const message of pendingMessages.splice(0)) ws.send(message);
	};
	socket = ws;
	return ws;
}

export function publishCanvasListChanged(): void {
	const ws = ensureRoomsSocket();
	const message = JSON.stringify({ type: "canvas-list-changed" });
	if (ws?.readyState === WebSocket.OPEN) ws.send(message);
	else pendingMessages.push(message);
}

export function subscribeCanvasListChanged(listener: () => void): () => void {
	ensureRoomsSocket();
	canvasListListeners.add(listener);
	return () => canvasListListeners.delete(listener);
}

export function subscribeRoomOccupancies(
	listener: (rooms: Record<string, number>) => void,
): () => void {
	ensureRoomsSocket();
	occupancyListeners.add(listener);
	return () => occupancyListeners.delete(listener);
}
