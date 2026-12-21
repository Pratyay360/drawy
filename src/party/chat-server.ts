import { DurableObject } from "cloudflare:workers";

const MAX_CHAT_HISTORY = 100;
const MAX_CHAT_TEXT = 2000;
const MAX_USERNAME = 60;

interface ChatMessage {
	id: string;
	username: string;
	color: string;
	text: string;
	at: number;
}

/** One Durable Object per canvas, named by the canvas id. It relays ephemeral
 * text chat between the sockets in one room using the Hibernation WebSocket
 * API. Messages are kept only in this isolate's memory — no storage API is
 * used — so they vanish when the room empties or the object hibernates. */
export class ChatServer extends DurableObject {
	private chatHistory: ChatMessage[] = [];

	override async fetch(request: Request): Promise<Response> {
		if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
			return new Response("Expected a WebSocket upgrade", { status: 400 });
		}

		const pair = new WebSocketPair();
		const [client, server] = [pair[0], pair[1]];
		this.ctx.acceptWebSocket(server);

		safeSend(
			server,
			JSON.stringify({ type: "chat-history", messages: this.chatHistory }),
		);

		return new Response(null, { status: 101, webSocket: client });
	}

	override webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
		if (typeof message !== "string") return;
		let data: { type?: string; payload?: unknown };
		try {
			data = JSON.parse(message) as { type?: string; payload?: unknown };
		} catch {
			return;
		}
		const payload = data.payload;
		if (!payload || typeof payload !== "object") return;
		const fields = payload as Record<string, unknown>;

		if (data.type === "typing") {
			// Typing notices are relayed only, never added to chat history.
			const username =
				typeof fields.username === "string" && fields.username.trim()
					? fields.username.trim().slice(0, MAX_USERNAME)
					: "Anonymous";
			this.broadcastToOthers(ws, JSON.stringify({ type: "typing", username }));
			return;
		}
		if (data.type !== "chat") return;

		const text =
			typeof fields.text === "string"
				? fields.text.trim().slice(0, MAX_CHAT_TEXT)
				: "";
		if (!text) return;
		const username =
			typeof fields.username === "string" && fields.username.trim()
				? fields.username.trim().slice(0, MAX_USERNAME)
				: "Anonymous";
		const color =
			typeof fields.color === "string" && fields.color.trim()
				? fields.color.trim().slice(0, 40)
				: "hsl(220, 70%, 55%)";
		const id =
			typeof fields.id === "string" && fields.id.trim()
				? fields.id.trim().slice(0, 80)
				: crypto.randomUUID();

		const chatMessage: ChatMessage = {
			id,
			username,
			color,
			text,
			at: Date.now(),
		};
		this.chatHistory.push(chatMessage);
		if (this.chatHistory.length > MAX_CHAT_HISTORY) {
			this.chatHistory.splice(0, this.chatHistory.length - MAX_CHAT_HISTORY);
		}

		this.broadcastToOthers(
			ws,
			JSON.stringify({ type: "chat", message: chatMessage }),
		);
	}

	private broadcastToOthers(sender: WebSocket, message: string) {
		for (const ws of this.ctx.getWebSockets()) {
			if (ws !== sender) safeSend(ws, message);
		}
	}
}

function safeSend(ws: WebSocket, message: string) {
	try {
		ws.send(message);
	} catch {
		// Closed sockets are cleaned up by the runtime.
	}
}
