import { exports } from "cloudflare:workers";
import serverEntry from "../server";
import { ApiServer } from "./api-server";
import { ChatServer } from "./chat-server";
import { EditorServer } from "./editor-server";
import { OccupancyServer } from "./occupancy-server";

export { ApiServer, ChatServer, EditorServer, OccupancyServer };

/** One worker serves both the site (TanStack Start) and the realtime rooms.
 * `/parties/:party/:room` is handled by Durable Objects; everything else —
 * SSR, API routes and static assets — falls through to TanStack Start. */
export default {
	async fetch(request: Request): Promise<Response> {
		const path = new URL(request.url).pathname.split("/").filter(Boolean);
		if (path[0] === "parties" && path.length >= 3) {
			const party = path[1];
			const room = decodeURIComponent(path.slice(2).join("/"));
			const binding =
				party === "main"
					? exports.EditorServer
					: party === "chat"
						? exports.ChatServer
						: party === "rooms"
							? exports.OccupancyServer
							: undefined;
			if (binding) return binding.getByName(room).fetch(request);
			return new Response("Unknown party", { status: 404 });
		}
		return serverEntry.fetch(request);
	},
};
