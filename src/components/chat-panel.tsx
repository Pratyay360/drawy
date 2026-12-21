import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
	type ChatMessage,
	ChatRealtime,
	type ChatState,
	chatQueryKey,
	chatQueryOptions,
	INITIAL_CHAT_STATE,
} from "#/utils/chat-realtime";

const MAX_HISTORY = 100;

function formatTime(at: number): string {
	return new Date(at).toLocaleTimeString(undefined, {
		hour: "2-digit",
		minute: "2-digit",
	});
}

function formatTyping(users: string[]): string {
	if (users.length === 1) return `${users[0]} is typing…`;
	if (users.length === 2) return `${users[0]} and ${users[1]} are typing…`;
	return `${users[0]} and ${users.length - 1} others are typing…`;
}

export function ChatPanel({
	canvasId,
	username,
}: {
	canvasId: string;
	username: string;
}) {
	const queryClient = useQueryClient();
	const { data: chat } = useQuery(chatQueryOptions(canvasId));
	const { messages, status } = chat;
	const [draft, setDraft] = useState("");
	const [typingUsers, setTypingUsers] = useState<string[]>([]);
	const realtimeRef = useRef<ChatRealtime | null>(null);
	const listRef = useRef<HTMLDivElement | null>(null);
	const typingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
		new Map(),
	);

	useEffect(() => {
		const rt = new ChatRealtime(canvasId, username);
		realtimeRef.current = rt;
		const typingTimers = typingTimersRef.current;

		const stopTyping = (name: string) => {
			const timer = typingTimers.get(name);
			if (timer) {
				clearTimeout(timer);
				typingTimers.delete(name);
			}
			setTypingUsers((prev) =>
				prev.includes(name) ? prev.filter((u) => u !== name) : prev,
			);
		};

		const setChat = (update: (prev: ChatState) => ChatState) => {
			queryClient.setQueryData<ChatState>(chatQueryKey(canvasId), (prev) =>
				update(prev ?? INITIAL_CHAT_STATE),
			);
		};

		const offHistory = rt.onHistory((history) => {
			setChat((prev) => {
				const byId = new Map<string, ChatMessage>();
				for (const m of history) byId.set(m.id, m);
				for (const m of prev.messages) if (!byId.has(m.id)) byId.set(m.id, m);
				return {
					...prev,
					messages: [...byId.values()]
						.sort((a, b) => a.at - b.at)
						.slice(-MAX_HISTORY),
				};
			});
		});
		const offMessage = rt.onMessage((message) => {
			stopTyping(message.username);
			setChat((prev) =>
				prev.messages.some((m) => m.id === message.id)
					? prev
					: {
							...prev,
							messages: [...prev.messages, message].slice(-MAX_HISTORY),
						},
			);
		});
		const offStatus = rt.onStatus((next) => {
			setChat((prev) => ({ ...prev, status: next }));
		});
		const offTyping = rt.onTyping((name) => {
			if (name === username) return;
			const existing = typingTimers.get(name);
			if (existing) clearTimeout(existing);
			typingTimers.set(
				name,
				setTimeout(() => stopTyping(name), 3000),
			);
			setTypingUsers((prev) => (prev.includes(name) ? prev : [...prev, name]));
		});
		rt.connect();

		return () => {
			offHistory();
			offMessage();
			offStatus();
			offTyping();
			rt.disconnect();
			realtimeRef.current = null;
			for (const timer of typingTimers.values()) clearTimeout(timer);
			typingTimers.clear();
			setTypingUsers([]);
		};
	}, [canvasId, username, queryClient]);

	useEffect(() => {
		const el = listRef.current;
		if (el) el.scrollTop = el.scrollHeight;
	}, [messages]);

	function handleSend() {
		const text = draft.trim();
		if (!text) return;
		if (realtimeRef.current?.send(text)) {
			setDraft("");
		}
	}

	return (
		<VStack gap={3} height="100%" padding={3} className="min-h-0">
			<VStack gap={1}>
				<HStack gap={2} align="center">
					<Icon icon={MessageSquare} size="sm" />
					<Heading level={3}>Chat</Heading>
				</HStack>
				<Text type="supporting">
					Ephemeral chat. Messages are not saved and can disappear at any time.
				</Text>
			</VStack>

			<div
				ref={listRef}
				className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto"
				role="log"
				aria-live="polite"
				aria-label="Chat messages"
			>
				{status !== "connected" && (
					<Text type="supporting">
						{status === "connecting"
							? "Connecting…"
							: "Connection lost — reconnecting…"}
					</Text>
				)}
				{messages.length === 0 ? (
					<Text type="supporting">
						No messages yet. Start the conversation.
					</Text>
				) : (
					messages.map((message) => {
						const isOwn = message.username === username;
						return (
							<div
								key={message.id}
								className="flex flex-col gap-1 border-b border-border pb-2"
							>
								<HStack gap={2} align="center">
									<span
										className="inline-block h-2 w-2 shrink-0 rounded-full"
										style={{ backgroundColor: message.color }}
									/>
									<Text weight="medium" maxLines={1}>
										{message.username}
										{isOwn ? " (you)" : ""}
									</Text>
									<Text type="supporting">{formatTime(message.at)}</Text>
								</HStack>
								<Text className="whitespace-pre-wrap break-words">
									{message.text}
								</Text>
							</div>
						);
					})
				)}
			</div>

			{typingUsers.length > 0 && (
				<Text type="supporting" aria-live="polite">
					{formatTyping(typingUsers)}
				</Text>
			)}

			<HStack gap={2} align="center">
				<TextInput
					label="Message"
					isLabelHidden
					value={draft}
					onChange={(value: string) => {
						setDraft(value);
						if (value.trim()) realtimeRef.current?.sendTyping();
					}}
					onKeyDown={(e: React.KeyboardEvent) => {
						if (e.key === "Enter" && !e.shiftKey) {
							e.preventDefault();
							handleSend();
						}
					}}
					placeholder="Write a message…"
					size="sm"
					width="100%"
				/>
				<Button
					label="Send"
					size="sm"
					variant="primary"
					icon={<Icon icon={Send} size="sm" />}
					isDisabled={!draft.trim() || status !== "connected"}
					onClick={handleSend}
				/>
			</HStack>
		</VStack>
	);
}
