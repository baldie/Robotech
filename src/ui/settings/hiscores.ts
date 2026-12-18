/**
 * The shared high-score board on the page (#1589, Slice 3): the ESC menu's
 * High scores (the top 10, the player's own lines marked) and the post at a
 * run's end. Render only reads: it talks to the relay (src/server/scores),
 * never to the run. If the relay can't be reached, the menu says so.
 */
import type { BoardView, PostRefusal, ScorePost } from '../../core/score/board';

/** The fetch it uses: the page's, or a test's. */
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** One row of the menu's list. */
export interface BoardRow {
	readonly rank: number;
	readonly name: string;
	readonly score: string;
	readonly detail: string;
	/** One of this device's own lines. */
	readonly mine: boolean;
}

export function boardRows(_view: BoardView, _mine: ReadonlySet<string>): BoardRow[] {
	return [];
}

export async function fetchBoard(_url: string, _fetch: Fetch): Promise<BoardView | null> {
	return { top: [], floor: 0 };
}

export type PostAnswer =
	| { readonly id: string; readonly rank: number | null; readonly view: BoardView }
	| { readonly refused: PostRefusal };

export async function postScore(
	_url: string,
	_post: ScorePost,
	_fetch: Fetch
): Promise<PostAnswer | null> {
	return { refused: 'kills' };
}

/** Where this device keeps its own lines' ids. */
export interface MineStore {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

export function mineIds(_store: MineStore | null): Set<string> {
	return new Set(['x']);
}

export function rememberMine(_store: MineStore | null, _id: string): void {}
