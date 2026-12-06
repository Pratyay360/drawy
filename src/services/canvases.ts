import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";
import { client } from "#/orpc/client";
import {
	publishCanvasListChanged,
	subscribeCanvasListChanged,
} from "../utils/realtime";

const CANVAS_SYNC_KEY = "drawy-canvas-sync";

function publishLocalCanvasSync(detail: {
	kind: string;
	canvasId?: string;
	title?: string;
	updatedAt?: string;
}) {
	try {
		if (typeof localStorage !== "undefined") {
			localStorage.setItem(
				CANVAS_SYNC_KEY,
				JSON.stringify({ ...detail, at: Date.now() }),
			);
		}
	} catch {
		// ignore
	}
	publishCanvasListChanged();
}

export interface Canvas {
	id: string;
	title: string;
	createdAt: string;
	updatedAt: string;
	owner: string;
	isOwner: boolean;
	sharedWith: string[];
	isPublic: boolean;
}

export interface CanvasVersion {
	id: string;
	title: string;
	createdAt: string;
	createdBy: string | null;
}

export interface CanvasVersionDetail extends CanvasVersion {
	elements: ExcalidrawElement[];
	appState: Partial<AppState>;
}

export interface CanvasData extends Canvas {
	elements: ExcalidrawElement[];
	appState: Partial<AppState>;
	files: BinaryFiles;
}

/**
 * Subscribe to canvas list changes from other tabs via localStorage.
 */
export function subscribeCanvasListUpdates({
	getCanvases: _getCanvases,
	setCanvases: _setCanvases,
	onRefresh,
}: {
	getCanvases: () => Canvas[];
	setCanvases: (canvases: Canvas[]) => void;
	onRefresh: () => void;
}): () => void {
	const handler = (e: StorageEvent) => {
		if (e.key === CANVAS_SYNC_KEY) onRefresh();
	};
	const offRoom = subscribeCanvasListChanged(onRefresh);
	if (typeof window !== "undefined") {
		window.addEventListener("storage", handler);
	}
	return () => {
		offRoom();
		if (typeof window !== "undefined") {
			window.removeEventListener("storage", handler);
		}
	};
}

function toCanvasData(row: {
	id: string;
	title: string;
	createdAt: string;
	updatedAt: string;
	owner: string;
	isOwner: boolean;
	sharedWith: string[];
	isPublic: boolean;
	elements?: unknown;
	appState?: unknown;
	files?: unknown;
}): CanvasData {
	return {
		id: row.id,
		title: row.title,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
		owner: row.owner,
		isOwner: row.isOwner,
		sharedWith: row.sharedWith,
		isPublic: row.isPublic,
		elements: Array.isArray(row.elements)
			? (row.elements as ExcalidrawElement[])
			: [],
		appState: row.appState as Partial<AppState>,
		files: row.files as BinaryFiles,
	};
}

export async function listCanvases(): Promise<Canvas[]> {
	return client.canvases.list();
}

export async function createCanvas(title: string): Promise<Canvas> {
	const canvas = await client.canvases.create({ title });
	publishLocalCanvasSync({ kind: "created", canvasId: canvas.id });
	return canvas;
}

export async function deleteCanvas(id: string): Promise<void> {
	await client.canvases.remove({ id });
	publishLocalCanvasSync({ kind: "deleted", canvasId: id });
}

export async function loadCanvas(id: string): Promise<CanvasData | null> {
	const canvas = await client.canvases.get({ id });
	if (!canvas) return null;
	return toCanvasData(canvas);
}

/** Anonymous read-only load. Returns null unless the owner enabled link sharing. */
export async function loadPublicCanvas(id: string): Promise<CanvasData | null> {
	const canvas = await client.canvases.getPublic({ id });
	if (!canvas) return null;
	return toCanvasData(canvas);
}

export async function setCanvasPublic(
	id: string,
	isPublic: boolean,
): Promise<void> {
	await client.canvases.setPublic({ id, isPublic });
	publishLocalCanvasSync({ kind: "shared", canvasId: id });
}

export async function listCanvasVersions(
	canvasId: string,
): Promise<CanvasVersion[]> {
	return client.canvases.versions.list({ canvasId });
}

export async function getCanvasVersion(
	canvasId: string,
	versionId: string,
): Promise<CanvasVersionDetail> {
	const version = await client.canvases.versions.get({
		canvasId,
		versionId,
	});
	return {
		...version,
		elements: Array.isArray(version.elements)
			? (version.elements as ExcalidrawElement[])
			: [],
		appState: (version.appState ?? {}) as Partial<AppState>,
	};
}

export async function restoreCanvasVersion(
	canvasId: string,
	versionId: string,
): Promise<void> {
	await client.canvases.versions.restore({ canvasId, versionId });
	publishLocalCanvasSync({
		kind: "restored",
		canvasId,
		updatedAt: new Date().toISOString(),
	});
}

export async function saveCanvas(
	id: string,
	elements: readonly ExcalidrawElement[],
	appState: Partial<AppState>,
	files?: BinaryFiles,
): Promise<void> {
	await client.canvases.save({
		id,
		elements: [...elements],
		appState: sanitizeExcalidrawAppState(appState),
		files: files || {},
	});
	publishLocalCanvasSync({
		kind: "saved",
		canvasId: id,
		updatedAt: new Date().toISOString(),
	});
}

export async function updateCanvasTitle(
	id: string,
	title: string,
): Promise<void> {
	await client.canvases.rename({ id, title });
	publishLocalCanvasSync({
		kind: "renamed",
		canvasId: id,
		title: title.trim() || "Untitled",
		updatedAt: new Date().toISOString(),
	});
}

export async function shareCanvas(
	id: string,
	targetUsername: string,
): Promise<void> {
	await client.canvases.share({ id, targetUsername });
	publishLocalCanvasSync({ kind: "shared", canvasId: id });
}

export async function unshareCanvas(
	id: string,
	targetUsername: string,
): Promise<void> {
	await client.canvases.unshare({ id, targetUsername });
	publishLocalCanvasSync({ kind: "shared", canvasId: id });
}

export async function listAvailableUsers(): Promise<string[]> {
	return client.canvases.listUsers();
}

export async function uploadCanvasAsset(
	canvasId: string,
	fileId: string,
	mimeType: string,
	base64Data: string,
): Promise<{ fileId: string; url: string; mimeType: string }> {
	return client.canvases.uploadAsset({
		canvasId,
		fileId,
		mimeType,
		base64Data,
	});
}

/** Keep only the app-state fields we persist, dropping transient or undefined state. */
export function sanitizeExcalidrawAppState(
	appState: Partial<AppState>,
): Partial<AppState> {
	const sanitized: Partial<AppState> = {
		viewBackgroundColor: "transparent",
	};
	if (!appState) return sanitized;
	if (appState.gridSize !== undefined) {
		sanitized.gridSize = appState.gridSize;
	}
	if (appState.zenModeEnabled !== undefined) {
		sanitized.zenModeEnabled = appState.zenModeEnabled;
	}
	if (appState.gridModeEnabled !== undefined) {
		sanitized.gridModeEnabled = appState.gridModeEnabled;
	}
	if (appState.viewModeEnabled !== undefined) {
		sanitized.viewModeEnabled = appState.viewModeEnabled;
	}
	return sanitized;
}
