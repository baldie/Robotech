/**
 * The server's HTTP (#1799, spec section 4.8): `GET /worlds` lists the worlds
 * and the total playing, for the title's count and the list; `GET /health` is
 * the host's. CORS allows the game's own origins only, and an unknown origin
 * is refused.
 */

import type { WorldOffer } from '../core/net/mp/worlds';

export interface HttpAsk {
	readonly method: string;
	readonly path: string;
	readonly origin: string | undefined;
}

export interface WorldsList {
	readonly worlds: readonly {
		readonly id: string;
		readonly biome?: string;
		readonly wave?: number;
		readonly playing: number;
		readonly seats: number;
		readonly taken?: readonly string[];
		/** Seats kept for players whose connection is gone (#4429): only their tokens get them. */
		readonly held?: readonly number[];
		/** Still in its lobby (#4494). */
		readonly lobby?: boolean;
	}[];
	readonly playing: number;
	/** New worlds to be had (#4494), for a page that knows of lobbies. */
	readonly offers?: readonly WorldOffer[];
}

export interface HttpAnswer {
	readonly status: number;
	readonly headers: Readonly<Record<string, string>>;
	readonly body: string;
}

const TEXT = { 'content-type': 'text/plain; charset=utf-8' };

export function answerHttp(
	ask: HttpAsk,
	worlds: WorldsList,
	allowed: (origin: string | undefined) => boolean
): HttpAnswer {
	if (ask.path === '/health')
		return ask.method === 'GET'
			? { status: 200, headers: TEXT, body: 'ok' }
			: { status: 405, headers: TEXT, body: 'GET only' };
	if (ask.path !== '/worlds') return { status: 404, headers: TEXT, body: 'not found' };
	if (!allowed(ask.origin)) return { status: 403, headers: TEXT, body: 'origin not allowed' };
	const cors = { 'access-control-allow-origin': ask.origin!, vary: 'Origin' };
	if (ask.method === 'OPTIONS')
		return {
			status: 204,
			headers: { ...cors, 'access-control-allow-methods': 'GET', 'access-control-max-age': '600' },
			body: ''
		};
	if (ask.method !== 'GET') return { status: 405, headers: { ...TEXT, ...cors }, body: 'GET only' };
	return {
		status: 200,
		headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors },
		body: JSON.stringify(worlds)
	};
}
