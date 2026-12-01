import type { Canvas } from "#/services/canvases";

const LOCAL_EVENT = "canvas-updated";
const BROADCAST_CHANNEL = "drawy-canvas-updates";
const TAB_ID =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2);

export type CanvasUpdateKind = "saved" | "created" | "deleted" | "renamed" | "shared" | "restored";

export interface CanvasUpdateDetail {
    kind: CanvasUpdateKind;
    canvasId?: string;
    title?: string;
    updatedAt?: string;
    canvas?: Canvas;
    fromOtherTab?: boolean;
}

let sharedChannel: BroadcastChannel | null = null;

function getBroadcastChannel(): BroadcastChannel | null {
    if (typeof BroadcastChannel === "undefined") return null;
    if (!sharedChannel) {
        sharedChannel = new BroadcastChannel(BROADCAST_CHANNEL);
    }
    return sharedChannel;
}

/** Notify the current tab (once) and other tabs in the same browser (once, via BroadcastChannel). */
export function publishCanvasEvent(detail: Omit<CanvasUpdateDetail, "fromOtherTab">) {
    if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent<CanvasUpdateDetail>(LOCAL_EVENT, { detail }));
    }
    const channel = getBroadcastChannel();
    channel?.postMessage({ type: LOCAL_EVENT, sender: TAB_ID, detail });
}

export function subscribeCanvasEvents(cb: (detail: CanvasUpdateDetail) => void): () => void {
    const onLocal = (event: Event) => {
        const detail = (event as CustomEvent<CanvasUpdateDetail>).detail;
        if (detail) cb(detail);
    };
    if (typeof window !== "undefined") {
        window.addEventListener(LOCAL_EVENT, onLocal);
    }

    const channel =
        typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(BROADCAST_CHANNEL) : null;
    const onBroadcast = (event: MessageEvent) => {
        const data = event.data as {
            type?: unknown;
            sender?: unknown;
            detail?: CanvasUpdateDetail;
        } | null;
        if (data?.type !== LOCAL_EVENT || data.sender === TAB_ID || !data.detail) return;
        cb({ ...data.detail, fromOtherTab: true });
    };
    channel?.addEventListener("message", onBroadcast);

    return () => {
        if (typeof window !== "undefined") {
            window.removeEventListener(LOCAL_EVENT, onLocal);
        }
        if (channel) {
            channel.removeEventListener("message", onBroadcast);
            channel.close();
        }
    };
}