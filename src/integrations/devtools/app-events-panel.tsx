import { useCallback, useEffect, useState } from "react";
import { drawyDevtoolsEvents } from "./events";

const MAX_EVENTS = 200;

interface CapturedEvent {
	id: number;
	time: string;
	type: string;
	payload: unknown;
}

let nextId = 0;

/** Product-specific Devtools panel: live typed events emitted by the app. */
export function AppEventsPanel() {
	const [events, setEvents] = useState<CapturedEvent[]>([]);

	useEffect(() => {
		return drawyDevtoolsEvents.onAll((event) => {
			setEvents((previous) =>
				[
					{
						id: nextId++,
						time: new Date().toLocaleTimeString(),
						type: event.type,
						payload: event.payload as unknown,
					},
					...previous,
				].slice(0, MAX_EVENTS),
			);
		});
	}, []);

	const clear = useCallback(() => setEvents([]), []);

	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				gap: 8,
				padding: 12,
				minWidth: 320,
				maxHeight: 420,
			}}
		>
			<div
				style={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 12,
				}}
			>
				<strong>Runtime events</strong>
				<button type="button" onClick={clear} disabled={events.length === 0}>
					Clear
				</button>
			</div>
			<p style={{ margin: 0, opacity: 0.7, fontSize: 12 }}>
				Typed events emitted by the app, including WebMCP tool calls.
			</p>
			<div
				style={{
					overflowY: "auto",
					display: "flex",
					flexDirection: "column",
					gap: 4,
				}}
			>
				{events.length === 0 ? (
					<span style={{ opacity: 0.6, fontSize: 12 }}>
						No events captured yet.
					</span>
				) : (
					events.map((event) => (
						<div
							key={event.id}
							style={{
								display: "grid",
								gridTemplateColumns: "auto auto 1fr",
								gap: 8,
								padding: "6px 8px",
								borderRadius: 6,
								background: "rgba(127, 127, 127, 0.12)",
								fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
								fontSize: 11,
							}}
						>
							<span style={{ opacity: 0.6 }}>{event.time}</span>
							<span style={{ color: "#e8a33d" }}>{event.type}</span>
							<span
								style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}
							>
								{event.payload === undefined
									? ""
									: JSON.stringify(event.payload)}
							</span>
						</div>
					))
				)}
			</div>
		</div>
	);
}
