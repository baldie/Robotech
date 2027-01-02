/**
 * Where the page finds the multiplayer server (#1799, spec sections 4.8 and 9.1):
 * public URLs, no secret. The choice is by build mode, never by hostname: a
 * production build (`vite build`, the deployed game) connects to the relay on
 * Google Cloud Run (#1586, #2044); `npm run dev` and the tests connect to
 * `npm run mp:server` (src/server) on the pinned local port. `?mpserver=<ws url>`
 * overrides both. Core reads no `import.meta.env`: the page passes
 * `import.meta.env.PROD` in as `prod`.
 */

/** The local server's port, pinned (never 5173, 4173 or 4180). */
export const MP_SERVER_PORT = 4188;

/** The local server's address (`npm run mp:server`). No page path joins it since #1880 A (#1898). */
export const MP_SERVER_URL = `ws://localhost:${MP_SERVER_PORT}`;

/** The live relay on Cloud Run (#1586, card #2028 C; `/health` answers `ok`). */
export const MP_RELAY_URL = 'wss://robotech-relay-820747493571.us-central1.run.app';

/** The server a build connects to by default: the relay in production, localhost otherwise. */
export function mpServerUrl(prod: boolean): string {
	return prod ? MP_RELAY_URL : MP_SERVER_URL;
}

// `sim`: `?mphost=on` picks the server's room (#1799). Its Experimental switch and main.ts's
// caller went with the tracer (#1880 A, #1898); a later phase brings its own switch and passes
// `import.meta.env.PROD`. `?mpserver=<ws url>` points it at another server (debug: a second
// machine on the same network, or the relay from `npm run dev`); a non-ws value is ignored.
export function pickMpHost(search: string, prod: boolean): string | null {
	const params = new URLSearchParams(search);
	if (params.get('mphost')?.trim().toLowerCase() !== 'on') return null;
	const other = params.get('mpserver')?.trim() ?? '';
	return /^wss?:\/\/[^\s/]+/i.test(other) ? other : mpServerUrl(prod);
}

/** What the title says for Multiplayer while the server cannot be reached (#4495). */
export const MULTIPLAYER_OFFLINE = 'Multiplayer offline';
