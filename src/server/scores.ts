/**
 * The shared high-score board on the relay (#1589, Slice 3): `GET /scores`
 * gives the menu the top 10 and the score to beat; `POST /scores` offers a
 * run's end (core/score/board `ScorePost`). The relay works out the score
 * itself and is the real gate: the name filter and the light anti-cheat run
 * here again. CORS allows the game's own origins only.
 */
import type { BoardEntry, BoardView, PostRefusal, ScorePost } from '../core/score/board';
import type { HttpAnswer } from './http';

/** Where the board is kept between starts. */
export interface ScoreStore {
	load(): readonly BoardEntry[];
	save(entries: readonly BoardEntry[]): void;
}

/** A store in memory: gone when the process ends. */
export function memoryStore(): ScoreStore {
	return { load: () => [], save: () => {} };
}

/** A store in one JSON file (`HISCORES_FILE`); a missing or broken file is an empty board. */
export function fileStore(_path: string): ScoreStore {
	return memoryStore();
}

export type PostResult =
	| { readonly entry: BoardEntry; readonly rank: number | null; readonly view: BoardView }
	| { readonly refused: PostRefusal };

export interface ScoreBoard {
	view(): BoardView;
	post(post: ScorePost, now: Date): PostResult;
}

export function createScoreBoard(_options: {
	readonly store?: ScoreStore;
	readonly newId?: () => string;
}): ScoreBoard {
	return {
		view: () => ({ top: [], floor: null }),
		post: () => ({ refused: 'kills' })
	};
}

/** A request's body's most bytes: a post is well under it. */
export const SCORE_BODY_MOST = 1024;
/** One address posts at most once in this long. */
export const POST_GAP_MS = 5000;

export interface ScoreAsk {
	readonly method: string;
	readonly origin: string | undefined;
	/** The forwarded address (src/server/address), null without one. */
	readonly address: string | null;
	readonly body: string;
	/** The relay's clock, ms since the epoch. */
	readonly now: number;
}

/** When each address last posted: one post per `POST_GAP_MS`, a null address never held. */
export interface PostGate {
	admit(address: string | null, now: number): boolean;
}

export function createPostGate(_gapMs = POST_GAP_MS): PostGate {
	return { admit: () => false };
}

export function answerScores(
	_ask: ScoreAsk,
	_board: ScoreBoard,
	_allowed: (origin: string | undefined) => boolean,
	_gate: PostGate
): HttpAnswer {
	return { status: 404, headers: {}, body: '' };
}
