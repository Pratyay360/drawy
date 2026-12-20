import type {} from "webmcp-types";
import { emitDevtoolsEvent } from "#/integrations/devtools/events";
import {
	createCanvas,
	deleteCanvas,
	listAvailableUsers,
	listCanvases,
	listCanvasVersions,
	loadCanvas,
	restoreCanvasVersion,
	setCanvasPublic,
	shareCanvas,
	unshareCanvas,
	updateCanvasTitle,
} from "#/services/canvases";

/** Keep execute inputs inferred from each tool's JSON schema. */
function defineTool<
	const TInputSchema extends object,
	const TOutputSchema extends object = object,
>(tool: WebMCP.ModelContextToolFromSchema<TInputSchema, TOutputSchema>) {
	return tool;
}

export type DrawyWebMCPTool = {
	name: string;
	description: string;
	inputSchema?: object;
	outputSchema?: object;
	annotations?: WebMCP.ToolAnnotations;
	// biome-ignore lint/suspicious/noExplicitAny: each concrete tool keeps its schema-inferred input type.
	execute: (args: any, options: { signal: AbortSignal }) => unknown;
};

interface ToolError {
	error: string;
	code?: string;
	retryable?: boolean;
	suggestion?: string;
}

/** An expected failure with guidance the agent can act on. */
class ActionError extends Error {
	constructor(
		message: string,
		readonly code: string,
		readonly suggestion?: string,
	) {
		super(message);
		this.name = "ActionError";
	}
}

function suggestionForCode(code: string): string | undefined {
	switch (code) {
		case "UNAUTHORIZED":
			return "Ask the user to sign in to Drawy, then try again.";
		case "NOT_FOUND":
			return "Call drawy.list_canvases to find valid canvas ids.";
		case "FORBIDDEN":
			return "The signed-in user does not have access to this canvas.";
		default:
			return undefined;
	}
}

function toToolError(error: unknown): ToolError {
	if (error instanceof ActionError) {
		return {
			error: error.message,
			code: error.code,
			...(error.suggestion ? { suggestion: error.suggestion } : {}),
		};
	}
	if (error instanceof Error && error.message) {
		const raw = error as Error & { code?: unknown; retryable?: unknown };
		const code =
			typeof raw.code === "string" && raw.code ? raw.code : "ACTION_FAILED";
		const retryable = raw.retryable === true || error instanceof TypeError;
		const suggestion = suggestionForCode(code);
		return {
			error: error.message,
			code,
			...(retryable ? { retryable: true } : {}),
			...(suggestion ? { suggestion } : {}),
		};
	}
	return {
		error: "The action failed. Try again.",
		code: "ACTION_FAILED",
		retryable: true,
	};
}

function abortError(): Error {
	const error = new Error("The action was cancelled.");
	error.name = "AbortError";
	return error;
}

/**
 * Run a tool that declares an outputSchema. Failures resolve as a structured
 * error object because rejecting would surface only a generic OperationError.
 */
async function runSchemaTool<T>(
	tool: string,
	signal: AbortSignal,
	execute: () => Promise<T>,
): Promise<T | ToolError> {
	const started = Date.now();
	emitDevtoolsEvent("webmcp-tool", { tool, status: "started" });
	try {
		if (signal.aborted) throw abortError();
		const result = await execute();
		emitDevtoolsEvent("webmcp-tool", {
			tool,
			status: "succeeded",
			durationMs: Date.now() - started,
		});
		return result;
	} catch (error) {
		if (signal.aborted) throw error;
		emitDevtoolsEvent("webmcp-tool", {
			tool,
			status: "failed",
			durationMs: Date.now() - started,
		});
		return toToolError(error);
	}
}

/**
 * Run a tool without an outputSchema. Throwing lets the WebMCP React hook turn
 * the message into an agent-visible error result.
 */
async function runActionTool<T>(
	tool: string,
	signal: AbortSignal,
	execute: () => Promise<T>,
): Promise<T> {
	const started = Date.now();
	emitDevtoolsEvent("webmcp-tool", { tool, status: "started" });
	try {
		if (signal.aborted) throw abortError();
		const result = await execute();
		emitDevtoolsEvent("webmcp-tool", {
			tool,
			status: "succeeded",
			durationMs: Date.now() - started,
		});
		return result;
	} catch (error) {
		if (signal.aborted) throw error;
		emitDevtoolsEvent("webmcp-tool", {
			tool,
			status: "failed",
			durationMs: Date.now() - started,
		});
		const payload = toToolError(error);
		throw new Error(
			payload.suggestion
				? `${payload.error} ${payload.suggestion}`
				: payload.error,
		);
	}
}

const ERROR_OUTPUT_SCHEMA = {
	type: "object",
	properties: {
		error: { type: "string" },
		code: { type: "string" },
		retryable: { type: "boolean" },
		suggestion: { type: "string" },
	},
	required: ["error"],
	additionalProperties: false,
} as const;

/** Pair a success schema with the structured error branch native tools resolve. */
function withErrorBranch(successSchema: object) {
	return { oneOf: [successSchema, ERROR_OUTPUT_SCHEMA] };
}

const PAGINATION_OUTPUT_PROPERTIES = {
	page: { type: "integer" },
	page_size: { type: "integer" },
	total_count: { type: "integer" },
	total_pages: { type: "integer" },
} as const;

const CANVAS_PAGE_SIZE = 8;
const USER_PAGE_SIZE = 20;

function paginate<T>(
	items: T[],
	page: number,
	pageSize: number,
	maxPageSize: number,
) {
	const size = Math.min(Math.max(1, Math.floor(pageSize)), maxPageSize);
	const total = items.length;
	const totalPages = Math.max(1, Math.ceil(total / size));
	const current = Math.min(Math.max(1, Math.floor(page)), totalPages);
	const start = (current - 1) * size;
	return {
		items: items.slice(start, start + size),
		page: current,
		page_size: size,
		total_count: total,
		total_pages: totalPages,
	};
}

const listCanvasesTool = defineTool({
	name: "drawy.list_canvases",
	description:
		"Lists the signed-in user's drawing canvases, most recently updated first. Use when the user asks what canvases they have or when you need to pick a canvas for another action.",
	annotations: { readOnlyHint: true, untrustedContentHint: true },
	inputSchema: {
		type: "object",
		properties: {
			page: {
				type: "integer",
				minimum: 1,
				description: "Page number to return, starting at 1.",
			},
			page_size: {
				type: "integer",
				minimum: 1,
				maximum: CANVAS_PAGE_SIZE,
				description: "Items per page (1-8). Defaults to 8.",
			},
		},
		additionalProperties: false,
	},
	outputSchema: withErrorBranch({
		type: "object",
		properties: {
			canvases: {
				type: "array",
				items: {
					type: "object",
					properties: {
						id: { type: "string" },
						title: { type: "string" },
						updatedAt: { type: "string" },
						isOwner: { type: "boolean" },
						isPublic: { type: "boolean" },
					},
					required: ["id", "title", "updatedAt", "isOwner", "isPublic"],
				},
			},
			...PAGINATION_OUTPUT_PROPERTIES,
		},
		required: [
			"canvases",
			"page",
			"page_size",
			"total_count",
			"total_pages",
		],
		additionalProperties: false,
	}),
	async execute({ page = 1, page_size = CANVAS_PAGE_SIZE }, { signal }) {
		return runSchemaTool("drawy.list_canvases", signal, async () => {
			const canvases = await listCanvases({ signal });
			const result = paginate(canvases, page, page_size, CANVAS_PAGE_SIZE);
			return {
				canvases: result.items.map(
					({ id, title, updatedAt, isOwner, isPublic }) => ({
						id,
						title,
						updatedAt,
						isOwner,
						isPublic,
					}),
				),
				page: result.page,
				page_size: result.page_size,
				total_count: result.total_count,
				total_pages: result.total_pages,
			};
		});
	},
});

const createCanvasTool = defineTool({
	name: "drawy.create_canvas",
	description:
		"Creates a new empty drawing canvas. Use when the user asks to start or make a new canvas.",
	inputSchema: {
		type: "object",
		properties: {
			title: { type: "string", description: "Title for the new canvas." },
		},
		required: ["title"],
		additionalProperties: false,
	},
	outputSchema: withErrorBranch({
		type: "object",
		properties: {
			id: { type: "string" },
			title: { type: "string" },
		},
		required: ["id", "title"],
		additionalProperties: false,
	}),
	async execute({ title }, { signal }) {
		return runSchemaTool("drawy.create_canvas", signal, async () => {
			const trimmed = title.trim();
			if (!trimmed) {
				throw new ActionError(
					"A non-empty title is required.",
					"INVALID_INPUT",
					"Ask the user for a canvas title, then call drawy.create_canvas again.",
				);
			}
			const canvas = await createCanvas(trimmed, { signal });
			return { id: canvas.id, title: canvas.title };
		});
	},
});

const getCanvasTool = defineTool({
	name: "drawy.get_canvas",
	description:
		"Inspects one canvas and summarizes its scene and sharing settings. Use when you need details about a canvas before changing or sharing it.",
	annotations: { readOnlyHint: true, untrustedContentHint: true },
	inputSchema: {
		type: "object",
		properties: {
			id: {
				type: "string",
				description: "Id of the canvas to inspect, from drawy.list_canvases.",
			},
		},
		required: ["id"],
		additionalProperties: false,
	},
	outputSchema: withErrorBranch({
		type: "object",
		properties: {
			id: { type: "string" },
			title: { type: "string" },
			updatedAt: { type: "string" },
			isOwner: { type: "boolean" },
			isPublic: { type: "boolean" },
			elementCount: { type: "integer" },
			elementTypes: {
				type: "object",
				additionalProperties: { type: "integer" },
			},
		},
		required: [
			"id",
			"title",
			"updatedAt",
			"isOwner",
			"isPublic",
			"elementCount",
			"elementTypes",
		],
		additionalProperties: false,
	}),
	async execute({ id }, { signal }) {
		return runSchemaTool("drawy.get_canvas", signal, async () => {
			const canvas = await loadCanvas(id, { signal });
			if (!canvas) {
				throw new ActionError(
					`Canvas ${id} was not found or is not accessible.`,
					"NOT_FOUND",
					"Call drawy.list_canvases to find valid canvas ids.",
				);
			}
			const elementTypes: Record<string, number> = {};
			for (const element of canvas.elements) {
				elementTypes[element.type] = (elementTypes[element.type] ?? 0) + 1;
			}
			return {
				id: canvas.id,
				title: canvas.title,
				updatedAt: canvas.updatedAt,
				isOwner: canvas.isOwner,
				isPublic: canvas.isPublic,
				elementCount: canvas.elements.length,
				elementTypes,
			};
		});
	},
});

const renameCanvasTool = defineTool({
	name: "drawy.rename_canvas",
	description:
		"Renames a canvas you own. Use when the user wants to change how a canvas appears in their list.",
	inputSchema: {
		type: "object",
		properties: {
			id: {
				type: "string",
				description: "Id of the canvas to rename, from drawy.list_canvases.",
			},
			title: { type: "string", description: "New title for the canvas." },
		},
		required: ["id", "title"],
		additionalProperties: false,
	},
	async execute({ id, title }, { signal }) {
		return runActionTool("drawy.rename_canvas", signal, async () => {
			const trimmed = title.trim();
			if (!trimmed) {
				throw new ActionError(
					"A non-empty title is required.",
					"INVALID_INPUT",
					"Ask the user for a new title, then call drawy.rename_canvas again.",
				);
			}
			await updateCanvasTitle(id, trimmed, { signal });
			return `Renamed canvas ${id} to "${trimmed}".`;
		});
	},
});

const deleteCanvasTool = defineTool({
	name: "drawy.delete_canvas",
	description:
		"Permanently deletes a canvas you own. Use only after the user confirms they want the canvas removed.",
	annotations: { consequentialHint: true },
	inputSchema: {
		type: "object",
		properties: {
			id: {
				type: "string",
				description: "Id of the canvas to delete, from drawy.list_canvases.",
			},
		},
		required: ["id"],
		additionalProperties: false,
	},
	async execute({ id }, { signal }) {
		return runActionTool("drawy.delete_canvas", signal, async () => {
			await deleteCanvas(id, { signal });
			return `Deleted canvas ${id}.`;
		});
	},
});

const listCanvasVersionsTool = defineTool({
	name: "drawy.list_canvas_versions",
	description:
		"Lists the saved versions of a canvas, newest first, so an older one can be restored. Use before restoring when the user wants to roll back changes.",
	annotations: { readOnlyHint: true, untrustedContentHint: true },
	inputSchema: {
		type: "object",
		properties: {
			id: {
				type: "string",
				description: "Id of the canvas, from drawy.list_canvases.",
			},
			page: {
				type: "integer",
				minimum: 1,
				description: "Page number to return, starting at 1.",
			},
			page_size: {
				type: "integer",
				minimum: 1,
				maximum: CANVAS_PAGE_SIZE,
				description: "Items per page (1-8). Defaults to 8.",
			},
		},
		required: ["id"],
		additionalProperties: false,
	},
	outputSchema: withErrorBranch({
		type: "object",
		properties: {
			versions: {
				type: "array",
				items: {
					type: "object",
					properties: {
						id: { type: "string" },
						title: { type: "string" },
						createdAt: { type: "string" },
						createdBy: { type: ["string", "null"] },
					},
					required: ["id", "title", "createdAt", "createdBy"],
				},
			},
			...PAGINATION_OUTPUT_PROPERTIES,
		},
		required: [
			"versions",
			"page",
			"page_size",
			"total_count",
			"total_pages",
		],
		additionalProperties: false,
	}),
	async execute({ id, page = 1, page_size = CANVAS_PAGE_SIZE }, { signal }) {
		return runSchemaTool("drawy.list_canvas_versions", signal, async () => {
			const versions = await listCanvasVersions(id, { signal });
			const result = paginate(versions, page, page_size, CANVAS_PAGE_SIZE);
			return {
				versions: result.items.map(
					({ id: versionId, title, createdAt, createdBy }) => ({
						id: versionId,
						title,
						createdAt,
						createdBy,
					}),
				),
				page: result.page,
				page_size: result.page_size,
				total_count: result.total_count,
				total_pages: result.total_pages,
			};
		});
	},
});

const restoreCanvasVersionTool = defineTool({
	name: "drawy.restore_canvas_version",
	description:
		"Restores a canvas you own to one of its saved versions, replacing the current scene. Use when the user asks to roll back or recover an earlier version.",
	inputSchema: {
		type: "object",
		properties: {
			canvasId: {
				type: "string",
				description: "Id of the canvas to restore.",
			},
			versionId: {
				type: "string",
				description:
					"Id of the saved version, from drawy.list_canvas_versions.",
			},
		},
		required: ["canvasId", "versionId"],
		additionalProperties: false,
	},
	async execute({ canvasId, versionId }, { signal }) {
		return runActionTool("drawy.restore_canvas_version", signal, async () => {
			await restoreCanvasVersion(canvasId, versionId, { signal });
			return `Restored canvas ${canvasId} to version ${versionId}.`;
		});
	},
});

const setCanvasPublicTool = defineTool({
	name: "drawy.set_canvas_public",
	description:
		"Turns public link sharing on or off for a canvas you own. Anyone with the link can view the canvas while sharing is on.",
	inputSchema: {
		type: "object",
		properties: {
			id: {
				type: "string",
				description: "Id of the canvas, from drawy.list_canvases.",
			},
			isPublic: {
				type: "boolean",
				description:
					"True to enable public link sharing, false to make the canvas private again.",
			},
		},
		required: ["id", "isPublic"],
		additionalProperties: false,
	},
	async execute({ id, isPublic }, { signal }) {
		return runActionTool("drawy.set_canvas_public", signal, async () => {
			await setCanvasPublic(id, isPublic, { signal });
			return `Canvas ${id} is now ${isPublic ? "public" : "private"}.`;
		});
	},
});

const listUsersTool = defineTool({
	name: "drawy.list_users",
	description:
		"Lists usernames that canvases can be shared with. Use before sharing a canvas when you do not know the other user's username.",
	annotations: { readOnlyHint: true, untrustedContentHint: true },
	inputSchema: {
		type: "object",
		properties: {
			page: {
				type: "integer",
				minimum: 1,
				description: "Page number to return, starting at 1.",
			},
			page_size: {
				type: "integer",
				minimum: 1,
				maximum: 50,
				description: "Items per page (1-50). Defaults to 20.",
			},
		},
		additionalProperties: false,
	},
	outputSchema: withErrorBranch({
		type: "object",
		properties: {
			users: { type: "array", items: { type: "string" } },
			...PAGINATION_OUTPUT_PROPERTIES,
		},
		required: ["users", "page", "page_size", "total_count", "total_pages"],
		additionalProperties: false,
	}),
	async execute({ page = 1, page_size = USER_PAGE_SIZE }, { signal }) {
		return runSchemaTool("drawy.list_users", signal, async () => {
			const users = await listAvailableUsers({ signal });
			const result = paginate(users, page, page_size, 50);
			return {
				users: result.items,
				page: result.page,
				page_size: result.page_size,
				total_count: result.total_count,
				total_pages: result.total_pages,
			};
		});
	},
});

const shareCanvasTool = defineTool({
	name: "drawy.share_canvas",
	description:
		"Shares a canvas you own with another user. Use drawy.list_users first when you need to find the other user's username.",
	inputSchema: {
		type: "object",
		properties: {
			id: {
				type: "string",
				description: "Id of the canvas to share, from drawy.list_canvases.",
			},
			username: {
				type: "string",
				description: "Username to share the canvas with.",
			},
		},
		required: ["id", "username"],
		additionalProperties: false,
	},
	async execute({ id, username }, { signal }) {
		return runActionTool("drawy.share_canvas", signal, async () => {
			const trimmed = username.trim();
			if (!trimmed) {
				throw new ActionError(
					"A non-empty username is required.",
					"INVALID_INPUT",
					"Call drawy.list_users to find a valid username.",
				);
			}
			await shareCanvas(id, trimmed, { signal });
			return `Shared canvas ${id} with ${trimmed}.`;
		});
	},
});

const unshareCanvasTool = defineTool({
	name: "drawy.unshare_canvas",
	description:
		"Removes another user's access to a canvas you own. Use when the user wants to revoke someone's access.",
	inputSchema: {
		type: "object",
		properties: {
			id: {
				type: "string",
				description: "Id of the canvas, from drawy.list_canvases.",
			},
			username: {
				type: "string",
				description: "Username whose access should be removed.",
			},
		},
		required: ["id", "username"],
		additionalProperties: false,
	},
	async execute({ id, username }, { signal }) {
		return runActionTool("drawy.unshare_canvas", signal, async () => {
			const trimmed = username.trim();
			if (!trimmed) {
				throw new ActionError(
					"A non-empty username is required.",
					"INVALID_INPUT",
					"Call drawy.list_users to find a valid username.",
				);
			}
			await unshareCanvas(id, trimmed, { signal });
			return `Removed ${trimmed}'s access to canvas ${id}.`;
		});
	},
});

export const webmcpTools: DrawyWebMCPTool[] = [
	listCanvasesTool,
	createCanvasTool,
	getCanvasTool,
	renameCanvasTool,
	deleteCanvasTool,
	listCanvasVersionsTool,
	restoreCanvasVersionTool,
	setCanvasPublicTool,
	listUsersTool,
	shareCanvasTool,
	unshareCanvasTool,
];
