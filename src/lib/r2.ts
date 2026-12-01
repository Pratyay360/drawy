import { getEnv } from "#/lib/cloudflare";

/** Every uploaded canvas asset lives under this prefix in the bucket. */
const ASSET_PREFIX = "canvas";

/** Strip anything that could escape the canvas folder or add path segments. */
function safeSegment(value: string): string {
    return value.replace(/[^A-Za-z0-9_-]/g, "");
}

export function assetKey(canvasId: string, fileId: string, extension: string): string {
    return `${ASSET_PREFIX}/${safeSegment(canvasId)}/${safeSegment(fileId)}.${safeSegment(extension) || "bin"}`;
}

/** Same-origin path served by the `/assets/*` route. */
export function assetUrl(key: string): string {
    return `/assets/${key}`;
}

/** Store one asset in the R2 bucket bound as `FILES`. */
export async function putAsset(
    key: string,
    body: ArrayBuffer | ArrayBufferView,
    mimeType: string,
): Promise<void> {
    await getEnv().FILES.put(key, body, {
        httpMetadata: {
            contentType: mimeType,
            // Keys are content-addressed by Excalidraw file ids, so they never change.
            cacheControl: "public, max-age=31536000, immutable",
        },
    });
}

/** Read an asset back for the `/assets/*` route. */
export async function getAsset(key: string): Promise<R2ObjectBody | null> {
    return getEnv().FILES.get(key);
}