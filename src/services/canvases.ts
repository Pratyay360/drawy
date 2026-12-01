import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";
import { client } from "#/orpc/client";
import { publishCanvasListChanged, subscribeCanvasListChanged } from "#/utils/canvas-realtime";
import {
    type CanvasUpdateDetail,
    publishCanvasEvent,
    subscribeCanvasEvents,
} from "#/utils/realtime";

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
 * Apply a local or cross-tab canvas update to an existing list when possible.
 * Returns `null` when a full `listCanvases()` refetch is needed.
 */
export function applyCanvasUpdateToList(
    canvases: Canvas[],
    detail: CanvasUpdateDetail,
): Canvas[] | null {
    if (detail.kind === "created" && detail.canvas) {
        return [detail.canvas, ...canvases.filter((c) => c.id !== detail.canvas!.id)];
    }

    if (detail.kind === "deleted" && detail.canvasId) {
        return canvases.filter((c) => c.id !== detail.canvasId);
    }

    if ((detail.kind === "saved" || detail.kind === "renamed") && detail.canvasId) {
        const idx = canvases.findIndex((c) => c.id === detail.canvasId);
        if (idx === -1) return null;
        const target = canvases[idx];
        const updated: Canvas = {
            ...target,
            title:
                detail.kind === "renamed" && detail.title !== undefined
                    ? detail.title
                    : target.title,
            updatedAt: detail.updatedAt ?? target.updatedAt,
        };
        return [updated, ...canvases.slice(0, idx), ...canvases.slice(idx + 1)];
    }

    return null;
}

/**
 * Subscribe a canvas list view (Sidebar, Home) to local, cross-tab, and
 * cross-client canvas updates, patching local state on incremental edits and
 * coalescing full `listCanvases()` refetches.
 */
export function subscribeCanvasListUpdates({
    getCanvases,
    setCanvases,
    onRefresh,
}: {
    getCanvases: () => Canvas[];
    setCanvases: (canvases: Canvas[]) => void;
    onRefresh: () => void;
}): () => void {
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
        if (refreshTimer !== null) return;
        refreshTimer = setTimeout(() => {
            refreshTimer = null;
            onRefresh();
        }, 50);
    };

    const unsubscribeEvents = subscribeCanvasEvents((detail) => {
        const next = applyCanvasUpdateToList(getCanvases(), detail);
        if (next !== null) {
            setCanvases(next);
            return;
        }
        scheduleRefresh();
    });
    const unsubscribeList = subscribeCanvasListChanged(scheduleRefresh);

    return () => {
        if (refreshTimer !== null) clearTimeout(refreshTimer);
        unsubscribeEvents();
        unsubscribeList();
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
        elements: Array.isArray(row.elements) ? (row.elements as ExcalidrawElement[]) : [],
        appState: row.appState as Partial<AppState>,
        files: row.files as BinaryFiles,
    };
}

export async function listCanvases(): Promise<Canvas[]> {
    return client.canvases.list();
}

export async function createCanvas(title: string): Promise<Canvas> {
    const canvas = await client.canvases.create({ title });
    publishCanvasEvent({ kind: "created", canvasId: canvas.id, canvas });
    publishCanvasListChanged();
    return canvas;
}

export async function deleteCanvas(id: string): Promise<void> {
    await client.canvases.remove({ id });
    publishCanvasEvent({ kind: "deleted", canvasId: id });
    publishCanvasListChanged();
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

export async function setCanvasPublic(id: string, isPublic: boolean): Promise<void> {
    await client.canvases.setPublic({ id, isPublic });
    publishCanvasEvent({ kind: "shared", canvasId: id });
    publishCanvasListChanged();
}

export async function listCanvasVersions(canvasId: string): Promise<CanvasVersion[]> {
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
        elements: Array.isArray(version.elements) ? (version.elements as ExcalidrawElement[]) : [],
        appState: (version.appState ?? {}) as Partial<AppState>,
    };
}

export async function restoreCanvasVersion(canvasId: string, versionId: string): Promise<void> {
    await client.canvases.versions.restore({ canvasId, versionId });
    publishCanvasEvent({
        kind: "restored",
        canvasId,
        updatedAt: new Date().toISOString(),
    });
    publishCanvasListChanged();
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
    publishCanvasEvent({
        kind: "saved",
        canvasId: id,
        updatedAt: new Date().toISOString(),
    });
}

export async function updateCanvasTitle(id: string, title: string): Promise<void> {
    await client.canvases.rename({ id, title });
    publishCanvasEvent({
        kind: "renamed",
        canvasId: id,
        title: title.trim() || "Untitled",
        updatedAt: new Date().toISOString(),
    });
    publishCanvasListChanged();
}

export async function shareCanvas(id: string, targetUsername: string): Promise<void> {
    await client.canvases.share({ id, targetUsername });
    publishCanvasEvent({ kind: "shared", canvasId: id });
    publishCanvasListChanged();
}

export async function unshareCanvas(id: string, targetUsername: string): Promise<void> {
    await client.canvases.unshare({ id, targetUsername });
    publishCanvasEvent({ kind: "shared", canvasId: id });
    publishCanvasListChanged();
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
export function sanitizeExcalidrawAppState(appState: Partial<AppState>): Partial<AppState> {
    if (!appState) return {};
    const sanitized: Partial<AppState> = {};
    if (appState.viewBackgroundColor !== undefined) {
        sanitized.viewBackgroundColor = appState.viewBackgroundColor;
    }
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