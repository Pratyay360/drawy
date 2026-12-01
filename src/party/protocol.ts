/**
 * Wire protocol shared by the Durable Object rooms and the browser client.
 *
 * Binary frames carry the Yjs awareness subset (presence + cursors); text
 * frames carry Excalidraw scene events as JSON. Keeping the constants in their
 * own module lets the browser import them without pulling in the Durable
 * Object classes (and their `cloudflare:workers` import).
 */

/** Awareness update: varUint8Array of an encoded `Awareness` update. */
export const MESSAGE_AWARENESS = 1;
/** Ask the room to send the awareness states it already knows about. */
export const MESSAGE_QUERY_AWARENESS = 3;

/** Text frames exchanged over the canvas room. */
export type SceneTextMessage =
    | { type: "scene"; payload: { elements: unknown; files?: unknown } }
    | { type: "saved"; payload?: unknown };

/** Text frames exchanged over the occupancy room. */
export type RoomsTextMessage =
    | { type: "rooms"; rooms: Record<string, number> }
    | { type: "canvas-list-changed" };