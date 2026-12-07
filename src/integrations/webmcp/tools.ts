import type {} from "webmcp-types";
import { emitDevtoolsEvent } from "#/integrations/devtools/events";
import {
	createCanvas,
	listCanvases,
	listCanvasVersions,
	loadCanvas,
	setCanvasPublic,
	updateCanvasTitle,
} from "#/services/canvases";

/** Keep execute inputs/outputs inferred from each tool's JSON schema. */
function defineTool<
	const TInputSchema extends object = object,
	const TOutputSchema extends object = object,
>(tool: WebMCP.ModelContextToolFromSchema<TInputSchema, TOutputSchema>) {
	return tool;
}

/** Emit typed Devtools events around every tool call for runtime inspection. */
async function runTool<T>(tool: string, execute: () => Promise<T>): Promise<T> {
	const started = Date.now();
	emitDevtoolsEvent("webmcp-tool", { tool, status: "started" });
	try {
		const result = await execute();
		emitDevtoolsEvent("webmcp-tool", {
			tool,
			status: "succeeded",
			durationMs: Date.now() - started,
		});
		return result;
	} catch (error) {
		emitDevtoolsEvent("webmcp-tool", {
			tool,
			status: "failed",
			durationMs: Date.now() - started,
		});
		throw error;
	}
}

const listCanvasesTool = defineTool({
	name: "drawy.list_canvases",
	title: "List canvases",
	description:
		"List the signed-in user's drawing canvases with their ids, titles and last-updated timestamps.",
	annotations: { readOnlyHint: true },
	inputSchema: {
		type: "object",
		properties: {},
		additionalProperties: false,
	} as const,
	async execute(_input) {
		return runTool("drawy.list_canvases", async () => {
			const canvases = await listCanvases();
			return {
				content: [
					{
						type: "text" as const,
						text: canvases.length
							? `Found ${canvases.length} canvas(es).`
							: "No canvases yet.",
					},
				],
				structuredContent: {
					canvases: canvases.map(
						({ id, title, updatedAt, isOwner, isPublic }) => ({
							id,
							title,
							updatedAt,
							isOwner,
							isPublic,
						}),
					),
				},
			};
		});
	},
});

const createCanvasTool = defineTool({
	name: "drawy.create_canvas",
	title: "Create a canvas",
	description:
		"Create a new empty drawing canvas with the given title and return its id.",
	inputSchema: {
		type: "object",
		properties: {
			title: { type: "string", description: "Title for the new canvas." },
		},
		required: ["title"],
		additionalProperties: false,
	} as const,
	async execute({ title }) {
		return runTool("drawy.create_canvas", async () => {
			const trimmed = title.trim();
			if (!trimmed) throw new Error("A non-empty title is required.");
			const canvas = await createCanvas(trimmed);
			return {
				content: [
					{
						type: "text" as const,
						text: `Created canvas "${canvas.title}" (${canvas.id}).`,
					},
				],
				structuredContent: { id: canvas.id, title: canvas.title },
			};
		});
	},
});

const getCanvasTool = defineTool({
	name: "drawy.get_canvas",
	title: "Inspect a canvas",
	description:
		"Load a canvas by id and summarize its scene: element count, element types, sharing state and last update.",
	annotations: { readOnlyHint: true },
	inputSchema: {
		type: "object",
		properties: {
			id: { type: "string", description: "Id of the canvas to inspect." },
		},
		required: ["id"],
		additionalProperties: false,
	} as const,
	async execute({ id }) {
		return runTool("drawy.get_canvas", async () => {
			const canvas = await loadCanvas(id);
			if (!canvas) {
				return {
					content: [
						{
							type: "text" as const,
							text: `Canvas ${id} was not found or is not accessible.`,
						},
					],
				};
			}
			const elementTypes = canvas.elements.reduce<Record<string, number>>(
				(counts, element) => {
					counts[element.type] = (counts[element.type] ?? 0) + 1;
					return counts;
				},
				{},
			);
			return {
				content: [
					{
						type: "text" as const,
						text: `"${canvas.title}" has ${canvas.elements.length} element(s).`,
					},
				],
				structuredContent: {
					id: canvas.id,
					title: canvas.title,
					updatedAt: canvas.updatedAt,
					isOwner: canvas.isOwner,
					isPublic: canvas.isPublic,
					elementCount: canvas.elements.length,
					elementTypes,
				},
			};
		});
	},
});

const renameCanvasTool = defineTool({
	name: "drawy.rename_canvas",
	title: "Rename a canvas",
	description: "Change the title of a canvas you own.",
	inputSchema: {
		type: "object",
		properties: {
			id: { type: "string", description: "Id of the canvas to rename." },
			title: { type: "string", description: "New title for the canvas." },
		},
		required: ["id", "title"],
		additionalProperties: false,
	} as const,
	async execute({ id, title }) {
		return runTool("drawy.rename_canvas", async () => {
			const trimmed = title.trim();
			if (!trimmed) throw new Error("A non-empty title is required.");
			await updateCanvasTitle(id, trimmed);
			return {
				content: [
					{
						type: "text" as const,
						text: `Renamed canvas ${id} to "${trimmed}".`,
					},
				],
				structuredContent: { id, title: trimmed },
			};
		});
	},
});

const listCanvasVersionsTool = defineTool({
	name: "drawy.list_canvas_versions",
	title: "List canvas versions",
	description: "List the saved versions of a canvas, newest metadata first.",
	annotations: { readOnlyHint: true },
	inputSchema: {
		type: "object",
		properties: {
			id: { type: "string", description: "Id of the canvas." },
		},
		required: ["id"],
		additionalProperties: false,
	} as const,
	async execute({ id }) {
		return runTool("drawy.list_canvas_versions", async () => {
			const versions = await listCanvasVersions(id);
			return {
				content: [
					{
						type: "text" as const,
						text: `Canvas ${id} has ${versions.length} saved version(s).`,
					},
				],
				structuredContent: {
					versions: versions.map(
						({ id: versionId, title, createdAt, createdBy }) => ({
							id: versionId,
							title,
							createdAt,
							createdBy,
						}),
					),
				},
			};
		});
	},
});

const setCanvasPublicTool = defineTool({
	name: "drawy.set_canvas_public",
	title: "Toggle canvas link sharing",
	description:
		"Enable or disable public link sharing for a canvas you own. Anyone with the link can view it when enabled.",
	annotations: { consequentialHint: true },
	inputSchema: {
		type: "object",
		properties: {
			id: { type: "string", description: "Id of the canvas." },
			isPublic: {
				type: "boolean",
				description:
					"True to make the canvas public, false to make it private.",
			},
		},
		required: ["id", "isPublic"],
		additionalProperties: false,
	} as const,
	async execute({ id, isPublic }) {
		return runTool("drawy.set_canvas_public", async () => {
			await setCanvasPublic(id, isPublic);
			return {
				content: [
					{
						type: "text" as const,
						text: `Canvas ${id} is now ${isPublic ? "public" : "private"}.`,
					},
				],
				structuredContent: { id, isPublic },
			};
		});
	},
});

/** Register each tool separately so its execute input stays inferred from its schema. */
export function registerWebMCPToolsOn(
	modelContext: WebMCP.ModelContext,
	signal: AbortSignal,
): Promise<PromiseSettledResult<void>[]> {
	return Promise.allSettled([
		modelContext.registerTool(listCanvasesTool, { signal }),
		modelContext.registerTool(createCanvasTool, { signal }),
		modelContext.registerTool(getCanvasTool, { signal }),
		modelContext.registerTool(renameCanvasTool, { signal }),
		modelContext.registerTool(listCanvasVersionsTool, { signal }),
		modelContext.registerTool(setCanvasPublicTool, { signal }),
	]);
}
