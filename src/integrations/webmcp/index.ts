import type {} from "webmcp-types";
import { registerWebMCPToolsOn } from "./tools";

let disposeTools: (() => void) | null = null;

/**
 * Expose Drawy's capabilities as WebMCP tools to browser AI agents.
 *
 * Call once at client startup. A shared AbortSignal unregisters every tool on
 * teardown/HMR, which also avoids duplicate-name errors when the module reloads.
 */
export function registerWebMCPTools(): () => void {
	if (disposeTools) return disposeTools;

	const modelContext = document.modelContext;
	if (!modelContext) {
		// WebMCP is still rolling out in browsers; the app works unchanged without it.
		return () => {};
	}

	const controller = new AbortController();
	const registration = registerWebMCPToolsOn(
		modelContext,
		controller.signal,
	).then((results) => {
		for (const result of results) {
			if (result.status === "rejected") {
				const error = result.reason as { name?: string };
				// A duplicate name during HMR is expected; surface anything else.
				if (error?.name !== "InvalidStateError") {
					console.error("[webmcp] Failed to register tool:", error);
				}
			}
		}
	});

	try {
		modelContext.waitForToolsUntil(registration);
	} catch (error) {
		console.warn("[webmcp] Could not announce tools:", error);
	}

	disposeTools = () => {
		controller.abort();
		disposeTools = null;
	};
	return disposeTools;
}

if (import.meta.hot) {
	import.meta.hot.dispose(() => disposeTools?.());
}
