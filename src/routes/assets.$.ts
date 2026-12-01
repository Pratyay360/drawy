import { createFileRoute } from "@tanstack/react-router";
import { getAsset } from "#/lib/r2";

const PREFIX = "/assets/";

/**
 * Streams uploaded canvas assets out of the R2 bucket. Keys are unguessable
 * Excalidraw file ids, and canvases only render assets they already reference.
 */
export const Route = createFileRoute("/assets/$")({
    server: {
        handlers: {
            GET: async ({ request }) => {
                let key: string;
                try {
                    key = decodeURIComponent(new URL(request.url).pathname.slice(PREFIX.length));
                } catch {
                    return new Response("Not found", { status: 404 });
                }
                if (!key) return new Response("Not found", { status: 404 });

                const object = await getAsset(key);
                if (!object) return new Response("Not found", { status: 404 });

                const headers = new Headers();
                object.writeHttpMetadata(headers);
                if (!headers.has("content-type")) {
                    headers.set("content-type", "application/octet-stream");
                }
                headers.set("etag", object.httpEtag);
                headers.set("x-content-type-options", "nosniff");
                return new Response(object.body, { headers });
            },
        },
    },
});