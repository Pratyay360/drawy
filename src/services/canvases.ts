import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";
import { queryOptions } from "@tanstack/react-query";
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
 * Subscribe to canvas list changes from other tabs via localStorage
 * and from other devices via the rooms socket.
 */
export function subscribeCanvasListUpdates(onRefresh: () => void): () => void {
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

export interface RequestOptions {
	signal?: AbortSignal;
}

/** Query keys for all server-side canvas data. Local editor and UI state
 * stays in Zustand stores instead. */
export const canvasKeys = {
	all: ["canvases"] as const,
	list: () => [...canvasKeys.all, "list"] as const,
	detail: (id: string) => [...canvasKeys.all, "detail", id] as const,
	publicDetail: (id: string) => [...canvasKeys.all, "public", id] as const,
	versions: (id: string) => [...canvasKeys.all, "versions", id] as const,
	availableUsers: () => [...canvasKeys.all, "users"] as const,
};

export const canvasesQueryOptions = () =>
	queryOptions({
		queryKey: canvasKeys.list(),
		queryFn: ({ signal }) => listCanvases({ signal }),
		staleTime: 30_000,
		retry: false,
	});

export const canvasQueryOptions = (id: string) =>
	queryOptions({
		queryKey: canvasKeys.detail(id),
		queryFn: ({ signal }) => loadCanvas(id, { signal }),
		staleTime: 0,
		retry: false,
	});

export const publicCanvasQueryOptions = (id: string) =>
	queryOptions({
		queryKey: canvasKeys.publicDetail(id),
		queryFn: () => loadPublicCanvas(id),
		staleTime: 0,
		retry: false,
	});

export const canvasVersionsQueryOptions = (id: string) =>
	queryOptions({
		queryKey: canvasKeys.versions(id),
		queryFn: ({ signal }) => listCanvasVersions(id, { signal }),
		staleTime: 0,
		retry: false,
	});

export const availableUsersQueryOptions = () =>
	queryOptions({
		queryKey: canvasKeys.availableUsers(),
		queryFn: ({ signal }) => listAvailableUsers({ signal }),
		staleTime: 30_000,
		retry: false,
	});

export async function listCanvases(
	options?: RequestOptions,
): Promise<Canvas[]> {
	return client.canvases.list({}, options);
}

export async function createCanvas(
	title: string,
	options?: RequestOptions,
): Promise<Canvas> {
	const canvas = await client.canvases.create({ title }, options);
	publishLocalCanvasSync({ kind: "created", canvasId: canvas.id });
	return canvas;
}

export async function deleteCanvas(
	id: string,
	options?: RequestOptions,
): Promise<void> {
	await client.canvases.remove({ id }, options);
	publishLocalCanvasSync({ kind: "deleted", canvasId: id });
}

export async function loadCanvas(
	id: string,
	options?: RequestOptions,
): Promise<CanvasData | null> {
	const canvas = await client.canvases.get({ id }, options);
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
	options?: RequestOptions,
): Promise<void> {
	await client.canvases.setPublic({ id, isPublic }, options);
	publishLocalCanvasSync({ kind: "shared", canvasId: id });
}

export async function listCanvasVersions(
	canvasId: string,
	options?: RequestOptions,
): Promise<CanvasVersion[]> {
	return client.canvases.versions.list({ canvasId }, options);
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
	options?: RequestOptions,
): Promise<void> {
	await client.canvases.versions.restore({ canvasId, versionId }, options);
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
	options?: RequestOptions,
): Promise<void> {
	await client.canvases.rename({ id, title }, options);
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
	options?: RequestOptions,
): Promise<void> {
	await client.canvases.share({ id, targetUsername }, options);
	publishLocalCanvasSync({ kind: "shared", canvasId: id });
}

export async function unshareCanvas(
	id: string,
	targetUsername: string,
	options?: RequestOptions,
): Promise<void> {
	await client.canvases.unshare({ id, targetUsername }, options);
	publishLocalCanvasSync({ kind: "shared", canvasId: id });
}

export async function listAvailableUsers(
	options?: RequestOptions,
): Promise<string[]> {
	return client.canvases.listUsers(undefined, options);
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
