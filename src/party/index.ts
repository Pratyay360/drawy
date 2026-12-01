import nitroWorker from "../../.output/server/index.mjs";
import type { Env } from "./server";

export { OccupancyServer } from "./rooms";
export { EditorServer } from "./server";

/** Party name -> Durable Object namespace, matching the paths clients use:
 * `/parties/main/:canvasId` and `/parties/rooms/:roomId`. */
const PARTY_ROUTE = /^\/parties\/(main|rooms)\/([^/]+)\/?$/;

/**
 * One worker serves both the site (Nitro) and the realtime rooms (Durable
 * Objects): `/parties/*` is resolved here and handed to the object's own
 * `fetch`, everything else — SSR and static assets — falls through to Nitro.
 *
 * There is no PartyKit/PartyServer layer in between: the namespace is looked
 * up by name and the request (upgrade included) is forwarded as-is.
 */
export default {
    ...nitroWorker,
    async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
        const match = PARTY_ROUTE.exec(new URL(request.url).pathname);
        if (match) {
            const [, party, rawRoom] = match;
            const namespace = party === "main" ? env.Main : env.Rooms;
            const roomId = namespace.idFromName(decodeURIComponent(rawRoom));
            return namespace.get(roomId).fetch(request);
        }
        return nitroWorker.fetch(request, env, ctx);
    },
};