import { EventClient } from "@tanstack/devtools-event-client";

/**
 * Typed events emitted by the app and inspected in TanStack Devtools.
 *
 * The client is a no-op in production builds (the package folds on NODE_ENV),
 * so emitting from app code is safe everywhere.
 */
export type DrawyDevtoolsEvents = {
	/** A change to the canvas store. */
	"canvas-action": {
		action: "set-canvas-data" | "set-save-status";
		timestamp: number;
		details?: Record<string, unknown>;
	};
	/** Generic state mutation from any store. */
	"store-action": {
		store: string;
		action: string;
		payload?: unknown;
	};
	/** A WebMCP tool invocation lifecycle event. */
	"webmcp-tool": {
		tool: string;
		status: "started" | "succeeded" | "failed";
		durationMs?: number;
	};
};

export class DrawyDevtoolsEventClient extends EventClient<DrawyDevtoolsEvents> {
	constructor() {
		super({ pluginId: "drawy", debug: true });
	}
}

export const drawyDevtoolsEvents = new DrawyDevtoolsEventClient();

/** Emit a typed devtools event for runtime inspection. */
export function emitDevtoolsEvent<TEvent extends keyof DrawyDevtoolsEvents>(
	type: TEvent,
	payload: DrawyDevtoolsEvents[TEvent],
): void {
	drawyDevtoolsEvents.emit(type, payload);
}
