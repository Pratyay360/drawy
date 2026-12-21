import { createRouterClient } from "@orpc/server";
import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { getDb } from "#/lib/db";
import { canvases } from "#/lib/db/schema";
import {
	authenticateMcpRequest,
	unauthorizedMcpResponse,
} from "#/lib/mcp-oauth.server";
import type { CurrentUser } from "#/lib/session";
import router from "#/orpc/router";
import {
	canReadCanvas,
	canWriteCanvas,
	maybeRecordPeriodicVersion,
	parseCanvasAppState,
	toMeta,
} from "#/orpc/router/canvases/helpers";

type Json = Record<string, unknown>;

interface ToolResult {
	[key: string]: unknown;
	content: { type: "text"; text: string }[];
	isError?: boolean;
}

function ok(data: unknown): ToolResult {
	return {
		content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
		structuredContent: (data && typeof data === "object" && !Array.isArray(data)
			? (data as Json)
			: { result: data }) as Json,
	};
}

function err(message: string, code = "ERROR"): ToolResult {
	return {
		content: [{ type: "text", text: `${code}: ${message}` }],
		structuredContent: { error: message, code },
		isError: true,
	};
}

function getApi(req: Request, user: CurrentUser | undefined) {
	return createRouterClient(router, {
		context: () => ({
			request: { headers: req.headers },
			user,
		}),
	});
}

async function requireUser(
	req: Request,
): Promise<CurrentUser | { error: ToolResult }> {
	const user = await authenticateMcpRequest(req);
	if (!user) {
		return {
			error: err(
				"Not authenticated. Authorize this MCP client through OAuth (or provide a valid OAuth access token or drawy-session cookie with this MCP request).",
				"UNAUTHORIZED",
			),
		};
	}
	return user;
}

function asUser(
	value: CurrentUser | { error: ToolResult },
): value is CurrentUser {
	return "username" in value;
}

function randomSeed(): number {
	return Math.floor(Math.random() * 2_000_000_000);
}

function randomVersionNonce(): number {
	return Math.floor(Math.random() * 2_000_000_000);
}

function newId(): string {
	return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
}

function normalizeColor(value: string | undefined, fallback: string): string {
	if (!value) return fallback;
	const v = value.trim();
	if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return v;
	if (/^(transparent|black|white)$/.test(v)) return v;
	return fallback;
}

type ElementType =
	"rectangle" | "ellipse" | "diamond" | "text" | "arrow" | "line" | "freedraw";

interface BaseShapeInput {
	type: ElementType;
	x?: number;
	y?: number;
	width?: number;
	height?: number;
	strokeColor?: string;
	backgroundColor?: string;
	fillStyle?: "hachure" | "cross-hatch" | "solid" | "zigzag";
	strokeWidth?: number;
	strokeStyle?: "solid" | "dashed" | "dotted";
	roughness?: number;
	opacity?: number;
	angle?: number;
	roundness?: "sharp" | "round" | null;
	locked?: boolean;
	label?: string;
	text?: string;
	fontSize?: number;
	fontFamily?: number;
	points?: [number, number][];
	startArrowhead?: "arrow" | "bar" | "dot" | "triangle" | null;
	endArrowhead?: "arrow" | "bar" | "dot" | "triangle" | null;
}

function baseElement(input: BaseShapeInput) {
	const type = input.type;
	const width =
		typeof input.width === "number" && Number.isFinite(input.width)
			? Math.max(0, input.width)
			: type === "text"
				? 200
				: 120;
	const height =
		typeof input.height === "number" && Number.isFinite(input.height)
			? Math.max(0, input.height)
			: type === "text"
				? 40
				: 80;
	const roundnessType = input.roundness === "round" ? 3 : null;
	return {
		id: newId(),
		type,
		x: typeof input.x === "number" && Number.isFinite(input.x) ? input.x : 0,
		y: typeof input.y === "number" && Number.isFinite(input.y) ? input.y : 0,
		width,
		height,
		angle:
			typeof input.angle === "number" && Number.isFinite(input.angle)
				? input.angle
				: 0,
		strokeColor: normalizeColor(input.strokeColor, "#1e1e1e"),
		backgroundColor: normalizeColor(input.backgroundColor, "transparent"),
		fillStyle: input.fillStyle ?? "hachure",
		strokeWidth:
			typeof input.strokeWidth === "number" &&
			Number.isFinite(input.strokeWidth)
				? Math.max(0.5, input.strokeWidth)
				: 2,
		strokeStyle: input.strokeStyle ?? "solid",
		roughness:
			typeof input.roughness === "number" && Number.isFinite(input.roughness)
				? Math.max(0, Math.min(2, Math.round(input.roughness)))
				: 1,
		opacity:
			typeof input.opacity === "number" && Number.isFinite(input.opacity)
				? Math.max(0, Math.min(100, Math.round(input.opacity)))
				: 100,
		roundness: roundnessType ? { type: roundnessType } : null,
		seed: randomSeed(),
		version: 1,
		versionNonce: randomVersionNonce(),
		index: null,
		isDeleted: false,
		groupIds: [] as string[],
		frameId: null,
		boundElements: null as unknown[] | null,
		updated: Date.now(),
		link: null,
		locked: input.locked === true,
		customData: undefined as Record<string, unknown> | undefined,
	};
}

function buildShape(input: BaseShapeInput): Record<string, unknown> {
	const base = baseElement(input);
	const type = input.type;

	if (type === "text") {
		const text = (input.text ?? input.label ?? "Text").toString();
		const fontSize =
			typeof input.fontSize === "number" && Number.isFinite(input.fontSize)
				? Math.max(8, Math.round(input.fontSize))
				: 20;
		const fontFamily =
			typeof input.fontFamily === "number" &&
			[1, 2, 3].includes(input.fontFamily)
				? input.fontFamily
				: 1;
		const lines = text.split("\n");
		const width = Math.max(
			base.width,
			Math.max(...lines.map((l) => l.length), 1) * fontSize * 0.6,
		);
		const lineHeight = 1.25;
		const height = Math.max(base.height, lines.length * fontSize * lineHeight);
		return {
			...base,
			width,
			height,
			text,
			fontSize,
			fontFamily,
			textAlign: "left",
			verticalAlign: "top",
			containerId: null,
			originalText: text,
			autoResize: true,
			lineHeight,
		};
	}

	if (type === "arrow" || type === "line") {
		const points: [number, number][] =
			Array.isArray(input.points) && input.points.length >= 2
				? input.points.map((p) => [
						typeof p?.[0] === "number" ? p[0] : 0,
						typeof p?.[1] === "number" ? p[1] : 0,
					])
				: [
						[0, 0],
						[Math.max(base.width, 1), Math.max(base.height, 1)],
					];
		const xs = points.map((p) => p[0]);
		const ys = points.map((p) => p[1]);
		const minX = Math.min(...xs);
		const minY = Math.min(...ys);
		const maxX = Math.max(...xs);
		const maxY = Math.max(...ys);
		const normPoints = points.map(
			(p) => [p[0] - minX, p[1] - minY] as [number, number],
		);
		return {
			...base,
			x: base.x + minX,
			y: base.y + minY,
			width: Math.max(1, maxX - minX),
			height: Math.max(1, maxY - minY),
			points: normPoints,
			lastCommittedPoint: null,
			startBinding: null,
			endBinding: null,
			startArrowhead: type === "arrow" ? (input.startArrowhead ?? null) : null,
			endArrowhead: type === "arrow" ? (input.endArrowhead ?? "arrow") : null,
		};
	}

	if (type === "freedraw") {
		const points: [number, number][] =
			Array.isArray(input.points) && input.points.length >= 2
				? input.points.map((p) => [
						typeof p?.[0] === "number" ? p[0] : 0,
						typeof p?.[1] === "number" ? p[1] : 0,
					])
				: [
						[0, 0],
						[Math.max(base.width, 1), Math.max(base.height, 1)],
					];
		const xs = points.map((p) => p[0]);
		const ys = points.map((p) => p[1]);
		const minX = Math.min(...xs);
		const minY = Math.min(...ys);
		const maxX = Math.max(...xs);
		const maxY = Math.max(...ys);
		const normPoints = points.map(
			(p) => [p[0] - minX, p[1] - minY] as [number, number],
		);
		return {
			...base,
			x: base.x + minX,
			y: base.y + minY,
			width: Math.max(1, maxX - minX),
			height: Math.max(1, maxY - minY),
			points: normPoints,
			pressures: [],
			simulatePressure: true,
			lastCommittedPoint: normPoints[normPoints.length - 1] ?? null,
		};
	}

	// rectangle / ellipse / diamond
	return base;
}

function summarizeElement(el: Record<string, unknown>) {
	return {
		id: el.id,
		type: el.type,
		x: el.x,
		y: el.y,
		width: el.width,
		height: el.height,
		angle: el.angle ?? 0,
		strokeColor: el.strokeColor,
		backgroundColor: el.backgroundColor,
		isDeleted: el.isDeleted === true,
		label:
			typeof el.text === "string"
				? el.text.slice(0, 120)
				: typeof el.originalText === "string"
					? (el.originalText as string).slice(0, 120)
					: undefined,
	};
}

async function loadCanvasRow(canvasId: string) {
	const [row] = await getDb()
		.select()
		.from(canvases)
		.where(eq(canvases.id, canvasId))
		.limit(1);
	return row ?? null;
}

function ensureArrayElements(value: unknown): Record<string, unknown>[] {
	return Array.isArray(value)
		? (value.filter((v) => v && typeof v === "object") as Record<
				string,
				unknown
			>[])
		: [];
}

async function persistElements(opts: {
	canvasId: string;
	row: NonNullable<Awaited<ReturnType<typeof loadCanvasRow>>>;
	elements: Record<string, unknown>[];
	username: string;
	title?: string;
}) {
	const { canvasId, row, elements, username } = opts;
	const raw = (
		row.appState && typeof row.appState === "object" ? row.appState : {}
	) as Record<string, unknown>;
	const exFiles = (
		raw.files && typeof raw.files === "object" ? raw.files : {}
	) as Record<string, unknown>;
	const mergedAppState = {
		...raw,
		sharedWith: parseCanvasAppState(row.appState).sharedWith,
		files: exFiles,
	};
	const title = opts.title ?? row.title ?? "Untitled";
	await getDb()
		.update(canvases)
		.set({
			elements,
			appState: mergedAppState,
			...(opts.title !== undefined ? { title: opts.title } : {}),
			updatedAt: new Date(),
		})
		.where(eq(canvases.id, canvasId));

	await maybeRecordPeriodicVersion(canvasId, {
		title,
		elements,
		appState: mergedAppState,
		createdBy: username,
	});
	return { elements, appState: mergedAppState };
}

function notifyCanvasRoom(canvasId: string, payload: unknown) {
	// Best-effort: poke the editor Durable Object so connected clients can react.
	// The editor room currently broadcasts scene/saved messages from clients;
	// there is no server-side scene mutation endpoint. We still persist to DB
	// (the source for initial load and MCP reads). Connected clients see the
	// change on reload/reopen; this keeps behavior honest and safe.
	void payload;
	void canvasId;
}

const shapeSchema = z.object({
	type: z.enum([
		"rectangle",
		"ellipse",
		"diamond",
		"text",
		"arrow",
		"line",
		"freedraw",
	]),
	x: z.number().optional(),
	y: z.number().optional(),
	width: z.number().optional(),
	height: z.number().optional(),
	strokeColor: z.string().optional(),
	backgroundColor: z.string().optional(),
	fillStyle: z.enum(["hachure", "cross-hatch", "solid", "zigzag"]).optional(),
	strokeWidth: z.number().optional(),
	strokeStyle: z.enum(["solid", "dashed", "dotted"]).optional(),
	roughness: z.number().min(0).max(2).optional(),
	opacity: z.number().min(0).max(100).optional(),
	angle: z.number().optional(),
	roundness: z.enum(["sharp", "round"]).nullable().optional(),
	locked: z.boolean().optional(),
	text: z.string().optional(),
	label: z.string().optional(),
	fontSize: z.number().optional(),
	fontFamily: z.number().optional(),
	points: z.array(z.tuple([z.number(), z.number()])).optional(),
	startArrowhead: z
		.enum(["arrow", "bar", "dot", "triangle"])
		.nullable()
		.optional(),
	endArrowhead: z
		.enum(["arrow", "bar", "dot", "triangle"])
		.nullable()
		.optional(),
});

export const mcpHandler = createMcpHandler((server) => {
	server.registerTool(
		"list_canvases",
		{
			title: "List canvases",
			description:
				"List canvases the signed-in user owns or that were shared with them (most recently updated first). Requires an authenticated Drawy session cookie on the MCP request.",
			inputSchema: z.object({}),
			annotations: { readOnlyHint: true },
		},
		async (_args, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const api = getApi(req, user);
			const items = await api.canvases.list({});
			return ok({ canvases: items, count: items.length });
		},
	);

	server.registerTool(
		"create_canvas",
		{
			title: "Create canvas",
			description: "Create a new empty canvas for the signed-in user.",
			inputSchema: z.object({
				title: z.string().min(1).describe("Canvas title"),
			}),
		},
		async ({ title }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const api = getApi(req, user);
			const canvas = await api.canvases.create({
				title: title.trim() || "Untitled",
			});
			return ok({
				canvas,
				message: `Created canvas "${canvas.title}" (${canvas.id}).`,
			});
		},
	);

	server.registerTool(
		"get_canvas",
		{
			title: "Get canvas",
			description:
				"Get a canvas by id, including metadata and a summary of its elements. Requires read access.",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
				includeElements: z
					.boolean()
					.optional()
					.describe(
						"Include the full elements array (can be large). Default false.",
					),
			}),
			annotations: { readOnlyHint: true },
		},
		async ({ canvasId, includeElements }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;

			const row = await loadCanvasRow(canvasId);
			if (!row) return err(`Canvas ${canvasId} was not found.`, "NOT_FOUND");
			if (!canReadCanvas(row, user.username)) {
				return err("You do not have access to this canvas.", "FORBIDDEN");
			}
			const elements = ensureArrayElements(row.elements);
			const summary = {
				canvas: toMeta(row, user.username),
				elementCount: elements.filter((e) => e.isDeleted !== true).length,
				elements: elements
					.filter((e) => e.isDeleted !== true)
					.slice(0, 200)
					.map((e) => summarizeElement(e)),
				...(includeElements ? { rawElements: elements } : {}),
			};
			return ok(summary);
		},
	);

	server.registerTool(
		"rename_canvas",
		{
			title: "Rename canvas",
			description: "Rename a canvas you can edit.",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
				title: z.string().min(1).describe("New title"),
			}),
		},
		async ({ canvasId, title }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const api = getApi(req, user);
			await api.canvases.rename({
				id: canvasId,
				title: title.trim() || "Untitled",
			});
			return ok({ ok: true, canvasId, title: title.trim() || "Untitled" });
		},
	);

	server.registerTool(
		"delete_canvas",
		{
			title: "Delete canvas",
			description: "Permanently delete a canvas you own.",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
			}),
			annotations: { destructiveHint: true },
		},
		async ({ canvasId }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const api = getApi(req, user);
			await api.canvases.remove({ id: canvasId });
			return ok({ ok: true, deleted: canvasId });
		},
	);

	server.registerTool(
		"set_canvas_public",
		{
			title: "Set canvas public sharing",
			description:
				"Enable or disable public link sharing for a canvas you own.",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
				isPublic: z
					.boolean()
					.describe("Whether the canvas is publicly viewable by link"),
			}),
		},
		async ({ canvasId, isPublic }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const api = getApi(req, user);
			const result = await api.canvases.setPublic({ id: canvasId, isPublic });
			return ok({ ok: true, canvasId, isPublic: result.isPublic });
		},
	);

	server.registerTool(
		"share_canvas",
		{
			title: "Share canvas with user",
			description: "Share a canvas you own with another Drawy username.",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
				targetUsername: z.string().min(1).describe("Username to share with"),
			}),
		},
		async ({ canvasId, targetUsername }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const api = getApi(req, user);
			await api.canvases.share({ id: canvasId, targetUsername });
			return ok({ ok: true, canvasId, sharedWith: targetUsername });
		},
	);

	server.registerTool(
		"unshare_canvas",
		{
			title: "Unshare canvas",
			description: "Remove a user from a canvas share list (owner only).",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
				targetUsername: z.string().min(1).describe("Username to remove"),
			}),
		},
		async ({ canvasId, targetUsername }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const api = getApi(req, user);
			await api.canvases.unshare({ id: canvasId, targetUsername });
			return ok({ ok: true, canvasId, removed: targetUsername });
		},
	);

	server.registerTool(
		"list_users",
		{
			title: "List users",
			description:
				"List Drawy usernames available for sharing (excludes the current user).",
			inputSchema: z.object({}),
			annotations: { readOnlyHint: true },
		},
		async (_args, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const api = getApi(req, user);
			const users = await api.canvases.listUsers(undefined);
			return ok({ users, count: users.length });
		},
	);

	server.registerTool(
		"list_shapes",
		{
			title: "List shapes",
			description:
				"List the shapes/elements on a canvas. Returns a compact summary (id, type, position, size, label). Use get_canvas with includeElements=true for full raw element data.",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
				includeDeleted: z
					.boolean()
					.optional()
					.describe("Include deleted elements. Default false."),
			}),
			annotations: { readOnlyHint: true },
		},
		async ({ canvasId, includeDeleted }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const row = await loadCanvasRow(canvasId);
			if (!row) return err(`Canvas ${canvasId} was not found.`, "NOT_FOUND");
			if (!canReadCanvas(row, user.username)) {
				return err("You do not have access to this canvas.", "FORBIDDEN");
			}
			const elements = ensureArrayElements(row.elements);
			const shapes = (
				includeDeleted ? elements : elements.filter((e) => e.isDeleted !== true)
			).map((e) => summarizeElement(e));
			return ok({ canvasId, count: shapes.length, shapes });
		},
	);

	server.registerTool(
		"create_shape",
		{
			title: "Create shape",
			description:
				"Add a shape/element to a canvas and persist it. Supports rectangle, ellipse, diamond, text, arrow, line, freedraw. For text set `text` (or `label`). For arrow/line/freedraw you may provide `points` as [[x,y], ...] relative to the shape origin. The change is saved to the canvas (connected browsers will see it after reload/sync).",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
				shape: shapeSchema.describe("Shape to create"),
			}),
		},
		async ({ canvasId, shape }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const row = await loadCanvasRow(canvasId);
			if (!row) return err(`Canvas ${canvasId} was not found.`, "NOT_FOUND");
			if (!canWriteCanvas(row, user.username)) {
				return err(
					"You do not have permission to edit this canvas.",
					"FORBIDDEN",
				);
			}
			const elements = ensureArrayElements(row.elements);
			const element = buildShape(shape as BaseShapeInput);
			elements.push(element);
			await persistElements({
				canvasId,
				row,
				elements,
				username: user.username,
			});
			notifyCanvasRoom(canvasId, { type: "shape_created", id: element.id });
			return ok({
				ok: true,
				canvasId,
				shape: summarizeElement(element),
				message: `Created ${String(element.type)} ${String(element.id)} on canvas ${canvasId}.`,
			});
		},
	);

	server.registerTool(
		"update_shape",
		{
			title: "Update shape",
			description:
				"Update properties of an existing shape/element by id (position, size, colors, text, rotation, lock, etc.). Only provided fields are changed.",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
				shapeId: z.string().describe("Element/shape id"),
				patch: z
					.object({
						x: z.number().optional(),
						y: z.number().optional(),
						width: z.number().optional(),
						height: z.number().optional(),
						angle: z.number().optional(),
						strokeColor: z.string().optional(),
						backgroundColor: z.string().optional(),
						fillStyle: z
							.enum(["hachure", "cross-hatch", "solid", "zigzag"])
							.optional(),
						strokeWidth: z.number().optional(),
						strokeStyle: z.enum(["solid", "dashed", "dotted"]).optional(),
						roughness: z.number().min(0).max(2).optional(),
						opacity: z.number().min(0).max(100).optional(),
						locked: z.boolean().optional(),
						isDeleted: z.boolean().optional(),
						text: z.string().optional(),
						label: z.string().optional(),
						fontSize: z.number().optional(),
						fontFamily: z.number().optional(),
						roundness: z.enum(["sharp", "round"]).nullable().optional(),
					})
					.describe("Fields to update"),
			}),
		},
		async ({ canvasId, shapeId, patch }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const row = await loadCanvasRow(canvasId);
			if (!row) return err(`Canvas ${canvasId} was not found.`, "NOT_FOUND");
			if (!canWriteCanvas(row, user.username)) {
				return err(
					"You do not have permission to edit this canvas.",
					"FORBIDDEN",
				);
			}
			const elements = ensureArrayElements(row.elements);
			const idx = elements.findIndex((e) => e.id === shapeId);
			if (idx < 0)
				return err(
					`Shape ${shapeId} was not found on canvas ${canvasId}.`,
					"NOT_FOUND",
				);
			const current = elements[idx];
			const next: Record<string, unknown> = {
				...current,
				updated: Date.now(),
				version: Number(current.version ?? 1) + 1,
				versionNonce: randomVersionNonce(),
			};

			const set = <K extends string>(key: K, value: unknown) => {
				if (value !== undefined) next[key] = value;
			};
			set("x", patch.x);
			set("y", patch.y);
			set("width", patch.width);
			set("height", patch.height);
			set("angle", patch.angle);
			set(
				"strokeColor",
				patch.strokeColor
					? normalizeColor(
							patch.strokeColor,
							String(current.strokeColor ?? "#1e1e1e"),
						)
					: undefined,
			);
			set(
				"backgroundColor",
				patch.backgroundColor
					? normalizeColor(
							patch.backgroundColor,
							String(current.backgroundColor ?? "transparent"),
						)
					: undefined,
			);
			set("fillStyle", patch.fillStyle);
			set("strokeWidth", patch.strokeWidth);
			set("strokeStyle", patch.strokeStyle);
			set("roughness", patch.roughness);
			set("opacity", patch.opacity);
			set("locked", patch.locked);
			set("isDeleted", patch.isDeleted);
			const text = patch.text ?? patch.label;
			if (text !== undefined) {
				next.text = String(text);
				next.originalText = String(text);
			}
			set("fontSize", patch.fontSize);
			set("fontFamily", patch.fontFamily);
			if (patch.roundness !== undefined) {
				next.roundness = patch.roundness === "round" ? { type: 3 } : null;
			}

			elements[idx] = next;
			await persistElements({
				canvasId,
				row,
				elements,
				username: user.username,
			});
			return ok({ ok: true, canvasId, shape: summarizeElement(next) });
		},
	);

	server.registerTool(
		"delete_shapes",
		{
			title: "Delete shapes",
			description:
				"Delete (soft-delete) one or more shapes from a canvas by id. This marks elements as deleted, matching Excalidraw semantics.",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
				shapeIds: z
					.array(z.string())
					.min(1)
					.describe("Shape/element ids to delete"),
			}),
			annotations: { destructiveHint: true },
		},
		async ({ canvasId, shapeIds }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const row = await loadCanvasRow(canvasId);
			if (!row) return err(`Canvas ${canvasId} was not found.`, "NOT_FOUND");
			if (!canWriteCanvas(row, user.username)) {
				return err(
					"You do not have permission to edit this canvas.",
					"FORBIDDEN",
				);
			}
			const wanted = new Set(shapeIds);
			const elements = ensureArrayElements(row.elements);
			let deleted = 0;
			const next = elements.map((el) => {
				if (!wanted.has(String(el.id)) || el.isDeleted === true) return el;
				deleted += 1;
				return {
					...el,
					isDeleted: true,
					updated: Date.now(),
					version: Number(el.version ?? 1) + 1,
					versionNonce: randomVersionNonce(),
				};
			});
			await persistElements({
				canvasId,
				row,
				elements: next,
				username: user.username,
			});
			return ok({
				ok: true,
				canvasId,
				deletedCount: deleted,
				requested: shapeIds.length,
			});
		},
	);

	server.registerTool(
		"clear_canvas",
		{
			title: "Clear canvas",
			description: "Remove all elements from a canvas (marks them deleted).",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
			}),
			annotations: { destructiveHint: true },
		},
		async ({ canvasId }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const row = await loadCanvasRow(canvasId);
			if (!row) return err(`Canvas ${canvasId} was not found.`, "NOT_FOUND");
			if (!canWriteCanvas(row, user.username)) {
				return err(
					"You do not have permission to edit this canvas.",
					"FORBIDDEN",
				);
			}
			const elements = ensureArrayElements(row.elements);
			const next = elements.map((el) =>
				el.isDeleted === true
					? el
					: {
							...el,
							isDeleted: true,
							updated: Date.now(),
							version: Number(el.version ?? 1) + 1,
							versionNonce: randomVersionNonce(),
						},
			);
			await persistElements({
				canvasId,
				row,
				elements: next,
				username: user.username,
			});
			return ok({ ok: true, canvasId, cleared: true });
		},
	);

	server.registerTool(
		"move_shapes",
		{
			title: "Move shapes",
			description: "Move one or more shapes by a delta (dx, dy).",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
				shapeIds: z
					.array(z.string())
					.min(1)
					.describe("Shape/element ids to move"),
				dx: z.number().describe("Horizontal delta in pixels"),
				dy: z.number().describe("Vertical delta in pixels"),
			}),
		},
		async ({ canvasId, shapeIds, dx, dy }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const row = await loadCanvasRow(canvasId);
			if (!row) return err(`Canvas ${canvasId} was not found.`, "NOT_FOUND");
			if (!canWriteCanvas(row, user.username)) {
				return err(
					"You do not have permission to edit this canvas.",
					"FORBIDDEN",
				);
			}
			const wanted = new Set(shapeIds);
			const elements = ensureArrayElements(row.elements);
			let moved = 0;
			const next = elements.map((el) => {
				if (!wanted.has(String(el.id)) || el.isDeleted === true) return el;
				moved += 1;
				return {
					...el,
					x: Number(el.x ?? 0) + dx,
					y: Number(el.y ?? 0) + dy,
					updated: Date.now(),
					version: Number(el.version ?? 1) + 1,
					versionNonce: randomVersionNonce(),
				};
			});
			await persistElements({
				canvasId,
				row,
				elements: next,
				username: user.username,
			});
			return ok({ ok: true, canvasId, movedCount: moved, dx, dy });
		},
	);

	server.registerTool(
		"duplicate_shapes",
		{
			title: "Duplicate shapes",
			description:
				"Duplicate shapes by id, offsetting the copies slightly so they are visible.",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
				shapeIds: z
					.array(z.string())
					.min(1)
					.describe("Shape/element ids to duplicate"),
				offsetX: z
					.number()
					.optional()
					.describe("X offset for copies (default 20)"),
				offsetY: z
					.number()
					.optional()
					.describe("Y offset for copies (default 20)"),
			}),
		},
		async ({ canvasId, shapeIds, offsetX, offsetY }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const row = await loadCanvasRow(canvasId);
			if (!row) return err(`Canvas ${canvasId} was not found.`, "NOT_FOUND");
			if (!canWriteCanvas(row, user.username)) {
				return err(
					"You do not have permission to edit this canvas.",
					"FORBIDDEN",
				);
			}
			const wanted = new Set(shapeIds);
			const elements = ensureArrayElements(row.elements);
			const copies: Record<string, unknown>[] = [];
			for (const el of elements) {
				if (!wanted.has(String(el.id)) || el.isDeleted === true) continue;
				copies.push({
					...el,
					id: newId(),
					x: Number(el.x ?? 0) + (offsetX ?? 20),
					y: Number(el.y ?? 0) + (offsetY ?? 20),
					seed: randomSeed(),
					version: 1,
					versionNonce: randomVersionNonce(),
					updated: Date.now(),
					boundElements: null,
					groupIds: [],
				});
			}
			const next = [...elements, ...copies];
			await persistElements({
				canvasId,
				row,
				elements: next,
				username: user.username,
			});
			return ok({
				ok: true,
				canvasId,
				duplicatedCount: copies.length,
				newShapeIds: copies.map((c) => String(c.id)),
			});
		},
	);

	server.registerTool(
		"list_canvas_versions",
		{
			title: "List canvas versions",
			description: "List saved version snapshots for a canvas (newest first).",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
			}),
			annotations: { readOnlyHint: true },
		},
		async ({ canvasId }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const api = getApi(req, user);
			const versions = await api.canvases.versions.list({ canvasId });
			return ok({ canvasId, versions, count: versions.length });
		},
	);

	server.registerTool(
		"restore_canvas_version",
		{
			title: "Restore canvas version",
			description:
				"Restore a canvas to a saved version snapshot. Requires edit access.",
			inputSchema: z.object({
				canvasId: z.string().describe("Canvas id"),
				versionId: z.string().describe("Version id from list_canvas_versions"),
			}),
		},
		async ({ canvasId, versionId }, extra) => {
			const req = extra?.http?.req as Request | undefined;
			if (!req) return err("Missing HTTP request context.", "NO_REQUEST");
			const user = await requireUser(req);
			if (!asUser(user)) return user.error;
			const api = getApi(req, user);
			await api.canvases.versions.restore({ canvasId, versionId });
			return ok({ ok: true, canvasId, restoredVersionId: versionId });
		},
	);
});

export async function handleMcpRequest(request: Request): Promise<Response> {
	const user = await authenticateMcpRequest(request);
	if (!user) {
		return unauthorizedMcpResponse(request, {
			invalidToken: request.headers.get("authorization") !== null,
		});
	}
	return mcpHandler(request);
}

export const Route = createFileRoute("/api/mcp")({
	server: {
		handlers: {
			GET: async ({ request }) => handleMcpRequest(request),
			POST: async ({ request }) => handleMcpRequest(request),
		},
	},
});
