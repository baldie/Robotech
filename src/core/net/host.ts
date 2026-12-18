/**
 * Where the page finds the multiplayer server (#1799, spec section 4.8): one
 * constant, a public URL and no secret. `npm run mp:server` (src/server)
 * listens on the pinned port below; the relay on Cloud Run (#1586) replaces
 * the URL when it lands.
 */

/** The local server's port, pinned (never 5173, 4173 or 4180). */
export const MP_SERVER_PORT = 4188;

/** The multiplayer server's address. No page path joins it since #1880 A (#1898). */
export const MP_SERVER_URL = `ws://localhost:${MP_SERVER_PORT}`;

// `sim`: `?mphost=on` picks the server's room (#1799). Its Experimental switch and main.ts's
// caller went with the tracer (#1880 A, #1898); a later phase brings its own switch. `?mpserver=<ws url>`
// points it at another server (debug: a second machine on the same network).
/** Stub (#2044, test first): the relay's address. */
export const MP_RELAY_URL: string = MP_SERVER_URL;

/** Stub (#2044, test first): the server a build connects to by default. */
export function mpServerUrl(_prod: boolean): string {
	return MP_SERVER_URL;
}

export function pickMpHost(search: string, _prod: boolean): string | null {
	const params = new URLSearchParams(search);
	if (params.get('mphost')?.trim().toLowerCase() !== 'on') return null;
	const other = params.get('mpserver')?.trim() ?? '';
	return /^wss?:\/\/[^\s/]+/i.test(other) ? other : MP_SERVER_URL;
}
