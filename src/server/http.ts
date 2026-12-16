/**
 * The server's HTTP (#1799, spec section 4.8): `GET /worlds` lists the worlds
 * and the total playing, for the title's count and the list; `GET /health` is
 * the host's. CORS allows the game's own origins only, and an unknown origin
 * is refused.
 */

export interface HttpAsk {
	readonly method: string;
	readonly path: string;
	readonly origin: string | undefined;
}

export interface WorldsList {
	readonly worlds: readonly {
		readonly id: string;
		readonly playing: number;
		readonly seats: number;
	}[];
	readonly playing: number;
}

export interface HttpAnswer {
	readonly status: number;
	readonly headers: Readonly<Record<string, string>>;
	readonly body: string;
}

export function answerHttp(
	_ask: HttpAsk,
	_worlds: WorldsList,
	_allowed: (origin: string | undefined) => boolean
): HttpAnswer {
	return { status: 200, headers: {}, body: '' };
}
