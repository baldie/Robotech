/**
 * The shared high-score board on the relay (#1589, Slice 3): `GET /scores`
 * gives the menu the top 10 and the score to beat; `POST /scores` offers a
 * run's end (core/score/board `ScorePost`). The relay works out the score
 * itself and is the real gate: the name filter and the light anti-cheat run
 * here again. CORS allows the game's own origins only.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import {
	boardView,
	isBoardEntry,
	isScorePost,
	rankOnBoard,
	postRefusal,
	scoutsIn,
	tidyName,
	type BoardEntry,
	type BoardList,
	type BoardView,
	type PostRefusal,
	type ScorePost
} from '../core/score/board';
import { scoreOf } from '../core/score/score';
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

export interface FileStoreFs {
	readFileSync: typeof readFileSync;
	writeFileSync: typeof writeFileSync;
	renameSync: typeof renameSync;
	rmSync: typeof rmSync;
}

const NODE_FS: FileStoreFs = { readFileSync, writeFileSync, renameSync, rmSync };

/** A store in one JSON file (`HISCORES_FILE`); a missing or broken file is an empty board. */
export function fileStore(path: string, fs: FileStoreFs = NODE_FS): ScoreStore {
	return {
		load() {
			try {
				const read: unknown = JSON.parse(fs.readFileSync(path, 'utf8'));
				return Array.isArray(read) ? read.filter(isBoardEntry) : [];
			} catch {
				return [];
			}
		},
		save(entries) {
			const json = JSON.stringify(entries);
			const next = `${path}.next`;
			// Written beside, then moved over: a crash mid-write never leaves half a board.
			// On Cloud Run's GCSFuse mount, rename over an existing object can fail; fall back to
			// writing the target directly and clean up the temp file (#2128).
			try {
				fs.writeFileSync(next, json);
				fs.renameSync(next, path);
			} catch {
				try {
					fs.rmSync(next, { force: true });
				} catch {
					// Best-effort cleanup of the stray temp file.
				}
				fs.writeFileSync(path, json);
			}
		}
	};
}

/** Earth's board's file (#2906), beside the city's. */
export const earthFile = (path: string): string => path.replace(/(\.json)?$/, '.earth$1');

/** Fastest runs board's file (#3750), beside the city's. */
export const speedFile = (path: string): string => path.replace(/(\.json)?$/, '.speed$1');

/** ...and the eight-wave runs' (#4358), a file of their own: the three-wave times stay in theirs, untouched. */
export const speed8File = (path: string): string => path.replace(/(\.json)?$/, '.speed8$1');

export type PostResult =
	| { readonly entry: BoardEntry; readonly rank: number | null; readonly view: BoardView }
	| { readonly refused: PostRefusal };

export interface ScoreBoard {
	/** Whose runs it keeps. */
	readonly list: BoardList;
	view(): BoardView;
	post(post: ScorePost, now: Date): PostResult;
}

export function createScoreBoard(options: {
	readonly store?: ScoreStore;
	readonly newId?: () => string;
	/** Absent: the city's. */
	readonly list?: BoardList;
}): ScoreBoard {
	const store = options.store ?? memoryStore();
	const newId = options.newId ?? randomUUID;
	const list = options.list ?? 'city';
	let entries = sortedLoad(store, list);
	return {
		list,
		view: () => boardView(entries, list),
		post(post, now) {
			const refused = postRefusal(post, list);
			if (refused) return { refused };
			const entry: BoardEntry = {
				id: newId(),
				name: tidyName(post.name),
				score: scoreOf({ ...post, scouts: scoutsIn(post, list) }),
				kills: post.kills,
				ms: Math.round(post.ms),
				wave: post.wave,
				date: now.toISOString(),
				build: post.build
			};
			const placed = rankOnBoard(entries, entry, list);
			if (placed.rank !== null) {
				entries = placed.entries;
				try {
					store.save(entries);
				} catch (e) {
					// A store that can't be written keeps the board in memory: the post still counts.
					console.warn('High scores: could not save the board', e);
				}
			}
			return { entry, rank: placed.rank, view: boardView(entries, list) };
		}
	};
}

/** The stored lines, ranked and cut to the top 100 (a hand-edited file may hold more). */
function sortedLoad(store: ScoreStore, list: BoardList): readonly BoardEntry[] {
	let out: readonly BoardEntry[] = [];
	for (const e of store.load()) out = rankOnBoard(out, e, list).entries;
	return out;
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

export function createPostGate(gapMs = POST_GAP_MS): PostGate {
	const last = new Map<string, number>();
	return {
		admit(address, now) {
			if (address === null) return true;
			const was = last.get(address);
			if (was !== undefined && now - was < gapMs) return false;
			// Forget the old ones, so the map never grows past the addresses of the last gap.
			if (last.size > 1000) for (const [a, t] of last) if (now - t >= gapMs) last.delete(a);
			last.set(address, now);
			return true;
		}
	};
}

const TEXT = { 'content-type': 'text/plain; charset=utf-8' };
const JSON_TYPE = { 'content-type': 'application/json', 'cache-control': 'no-store' };

export function answerScores(
	ask: ScoreAsk,
	board: ScoreBoard,
	allowed: (origin: string | undefined) => boolean,
	gate: PostGate
): HttpAnswer {
	if (!allowed(ask.origin)) return { status: 403, headers: TEXT, body: 'origin not allowed' };
	const cors = { 'access-control-allow-origin': ask.origin!, vary: 'Origin' };
	const json = (status: number, body: unknown): HttpAnswer => ({
		status,
		headers: { ...JSON_TYPE, ...cors },
		body: JSON.stringify(body)
	});
	if (ask.method === 'OPTIONS')
		return {
			status: 204,
			headers: {
				...cors,
				'access-control-allow-methods': 'GET, POST',
				'access-control-allow-headers': 'content-type',
				'access-control-max-age': '600'
			},
			body: ''
		};
	if (ask.method === 'GET') return json(200, board.view());
	if (ask.method !== 'POST')
		return { status: 405, headers: { ...TEXT, ...cors }, body: 'GET or POST only' };
	if (Buffer.byteLength(ask.body) > SCORE_BODY_MOST)
		return { status: 413, headers: { ...TEXT, ...cors }, body: 'too large' };
	let post: unknown;
	try {
		post = JSON.parse(ask.body);
	} catch {
		return json(400, { refused: 'shape' });
	}
	if (!isScorePost(post)) return json(400, { refused: 'shape' });
	// A refused name costs no wait: the player fixes it and saves again.
	const refused = postRefusal(post, board.list);
	if (refused) return json(400, { refused });
	if (!gate.admit(ask.address, ask.now))
		return { status: 429, headers: { ...TEXT, ...cors }, body: 'one score at a time' };
	const result = board.post(post, new Date(ask.now));
	if ('refused' in result) return json(400, { refused: result.refused });
	return json(201, { id: result.entry.id, rank: result.rank, view: result.view });
}
