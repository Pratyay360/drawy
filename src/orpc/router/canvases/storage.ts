import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { base64ToBytes } from "#/lib/base64";
import { getDb } from "#/lib/db";
import { canvases } from "#/lib/db/schema";
import { assetKey, assetUrl, putAsset } from "#/lib/r2";
import { base } from "../../context";
import { parseCanvasAppState } from "./helpers";

/** Assets are drawn by Excalidraw, so anything that is not an image is refused. */
const MIME_TYPE_PATTERN = /^image\/[a-z0-9.+-]+$/i;

export const uploadAsset = base
    .input(
        z.object({
            canvasId: z.string(),
            fileId: z.string(),
            mimeType: z.string(),
            base64Data: z.string(),
        }),
    )
    .output(z.object({ fileId: z.string(), url: z.string(), mimeType: z.string() }))
    .handler(async ({ input, context }) => {
        const username = context.user?.username;
        if (!username)
            throw new ORPCError("UNAUTHORIZED", {
                message: "Not authenticated",
            });

        const [existing] = await getDb()
            .select({ userId: canvases.userId, appState: canvases.appState })
            .from(canvases)
            .where(eq(canvases.id, input.canvasId))
            .limit(1);

        if (!existing) throw new ORPCError("NOT_FOUND", { message: "Canvas not found" });

        const shared = parseCanvasAppState(existing.appState).sharedWith;
        if (existing.userId !== username && !shared.includes(username)) {
            throw new ORPCError("FORBIDDEN", {
                message: "No permission to upload assets to this canvas.",
            });
        }

        if (!MIME_TYPE_PATTERN.test(input.mimeType)) {
            throw new ORPCError("BAD_REQUEST", {
                message: "Only image uploads are supported.",
            });
        }

        let cleanBase64 = input.base64Data;
        const commaIdx = cleanBase64.indexOf(",");
        if (commaIdx !== -1) cleanBase64 = cleanBase64.slice(commaIdx + 1);

        if (!cleanBase64) throw new ORPCError("BAD_REQUEST", { message: "Empty image data" });
        if (!/^[A-Za-z0-9+/=_-]+$/.test(cleanBase64.slice(0, 1000))) {
            throw new ORPCError("BAD_REQUEST", {
                message: "Invalid base64 image data",
            });
        }

        let bytes: Uint8Array<ArrayBuffer>;
        try {
            bytes = base64ToBytes(cleanBase64);
        } catch {
            throw new ORPCError("BAD_REQUEST", { message: "Invalid base64 string." });
        }
        if (bytes.length === 0)
            throw new ORPCError("BAD_REQUEST", {
                message: "Invalid base64 string.",
            });

        const extension = input.mimeType.split("/")[1]?.replace(/\+xml$/, "") || "bin";
        const key = assetKey(input.canvasId, input.fileId, extension);
        await putAsset(key, bytes, input.mimeType);

        return {
            fileId: input.fileId,
            url: `${assetUrl(key)}?v=${Date.now()}`,
            mimeType: input.mimeType,
        };
    });