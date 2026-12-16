/**
 * Where the page finds the multiplayer server (#1799, spec section 4.8): one
 * constant, a public URL and no secret. `npm run mp:server` (src/server)
 * listens on the pinned port below; the relay on Cloud Run (#1586) replaces
 * the URL when it lands.
 */

/** The local server's port, pinned (never 5173, 4173 or 4180). */
export const MP_SERVER_PORT = 0;

/** The server the page connects to with `?mphost=on`. */
export const MP_SERVER_URL = '';

// `sim`: Options > Experimental > Multiplayer tracer: through the server (#1799). With
// `?mptabs=on` too, the tracer's room is the server's and not the tabs'. `?mpserver=<ws url>`
// points it at another server (debug: a second machine on the same network).
export function pickMpHost(_search: string): string | null {
	return null;
}
