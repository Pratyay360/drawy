import { queryOptions } from "@tanstack/react-query";
import { roomUrl } from "./realtime";

export interface ChatMessage {
	id: string;
	username: string;
	color: string;
	text: string;
	at: number;
}

export type ChatStatus = "connecting" | "connected" | "offline";

export interface ChatState {
	messages: ChatMessage[];
	status: ChatStatus;
}

export const INITIAL_CHAT_STATE: ChatState = {
	messages: [],
	status: "connecting",
};

export const chatQueryKey = (canvasId: string) => ["chat", canvasId] as const;

/** Chat state lives only in the Query cache. There is no fetch: messages are
 * pushed by the room socket, and nothing is written to storage. */
export const chatQueryOptions = (canvasId: string) =>
	queryOptions({
		queryKey: chatQueryKey(canvasId),
		queryFn: (): ChatState => INITIAL_CHAT_STATE,
		initialData: INITIAL_CHAT_STATE,
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 0,
	});

type HistoryCb = (messages: ChatMessage[]) => void;
type MessageCb = (message: ChatMessage) => void;
type StatusCb = (status: ChatStatus) => void;
type TypingCb = (username: string) => void;

const TYPING_THROTTLE_MS = 1500;

function isChatMessage(value: unknown): value is ChatMessage {
	if (!value || typeof value !== "object") return false;
	const v = value as Record<string, unknown>;
	return (
		typeof v.id === "string" &&
		typeof v.username === "string" &&
		typeof v.text === "string" &&
		typeof v.at === "number"
	);
}

/** Ephemeral text chat for one canvas room. Messages are relayed by the room
 * Durable Object and kept only in memory — nothing is saved to the database. */
export class ChatRealtime {
	private socket: WebSocket | undefined;
	private historyCbs = new Set<HistoryCb>();
	private messageCbs = new Set<MessageCb>();
	private statusCbs = new Set<StatusCb>();
	private typingCbs = new Set<TypingCb>();
	private lastTypingAt = 0;
	private status: ChatStatus = "connecting";
	private retryTimer: ReturnType<typeof setTimeout> | null = null;
	private readonly color = `hsl(${Math.floor(Math.random() * 360)}, 70%, 55%)`;

	constructor(
		private readonly canvasId: string,
		private readonly username: string = "Anonymous",
	) {}

	connect(): void {
		if (this.socket || typeof window === "undefined") return;
		this.setStatus("connecting");

		const socket = new WebSocket(roomUrl("chat", this.canvasId));
		socket.onopen = () => {
			if (this.socket !== socket) return;
			this.setStatus("connected");
		};
		socket.onmessage = (event) => {
			if (typeof event.data !== "string") return;
			try {
				const data = JSON.parse(event.data) as {
					type?: string;
					message?: unknown;
					messages?: unknown;
					username?: unknown;
				};
				if (data.type === "chat-history" && Array.isArray(data.messages)) {
					const history = data.messages.filter(isChatMessage);
					for (const cb of this.historyCbs) cb(history);
				} else if (data.type === "chat" && isChatMessage(data.message)) {
					for (const cb of this.messageCbs) cb(data.message);
				} else if (
					data.type === "typing" &&
					typeof data.username === "string"
				) {
					for (const cb of this.typingCbs) cb(data.username);
				}
			} catch {
				// ignore malformed frames
			}
		};
		socket.onclose = () => {
			if (this.socket !== socket) return;
			this.socket = undefined;
			this.setStatus("offline");
			this.retryTimer = setTimeout(() => {
				this.retryTimer = null;
				this.connect();
			}, 2000);
		};
		socket.onerror = () => {
			socket.close();
		};
		this.socket = socket;
	}

	/** Send a chat message. Returns false when the socket is not open. */
	send(text: string): boolean {
		const trimmed = text.trim();
		if (!trimmed) return false;
		const socket = this.socket;
		if (!socket || socket.readyState !== WebSocket.OPEN) return false;
		const id =
			globalThis.crypto?.randomUUID?.() ??
			`msg-${Date.now()}-${Math.random().toString(36).slice(2)}`;
		socket.send(
			JSON.stringify({
				type: "chat",
				payload: {
					id,
					username: this.username,
					color: this.color,
					text: trimmed.slice(0, 2000),
				},
			}),
		);
		for (const cb of this.messageCbs) {
			cb({
				id,
				username: this.username,
				color: this.color,
				text: trimmed.slice(0, 2000),
				at: Date.now(),
			});
		}
		return true;
	}

	/** Tell others in the room that this user is typing. Throttled, so a fast
	 * typist sends at most one notice every 1.5 seconds. */
	sendTyping(): void {
		const socket = this.socket;
		if (!socket || socket.readyState !== WebSocket.OPEN) return;
		const now = Date.now();
		if (now - this.lastTypingAt < TYPING_THROTTLE_MS) return;
		this.lastTypingAt = now;
		socket.send(
			JSON.stringify({
				type: "typing",
				payload: { username: this.username },
			}),
		);
	}

	onHistory(cb: HistoryCb): () => void {
		this.historyCbs.add(cb);
		return () => this.historyCbs.delete(cb);
	}

	onMessage(cb: MessageCb): () => void {
		this.messageCbs.add(cb);
		return () => this.messageCbs.delete(cb);
	}

	onStatus(cb: StatusCb): () => void {
		this.statusCbs.add(cb);
		cb(this.status);
		return () => this.statusCbs.delete(cb);
	}

	onTyping(cb: TypingCb): () => void {
		this.typingCbs.add(cb);
		return () => this.typingCbs.delete(cb);
	}

	disconnect(): void {
		if (this.retryTimer) {
			clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
		const socket = this.socket;
		this.socket = undefined;
		socket?.close();
	}

	private setStatus(status: ChatStatus): void {
		this.status = status;
		for (const cb of this.statusCbs) cb(status);
	}
}
