/**
 * The shared high-score board (#1589, Slice 3): what a page posts at a run's
 * end, the checks the relay makes before it keeps it, and the board itself,
 * the top 100, of which the ESC menu shows the top 10. Pure core: the relay
 * (src/server/scores) and the page (ui/settings/hiscores) run the same code.
 */
import type { NameRefusal } from './vulgar';

/** How many the relay keeps, how many the menu shows, a build label's most characters. */
export const BOARD = { keep: 100, show: 10, buildMost: 40 } as const;

/** What a page posts at a run's end. The score is never sent: the relay works it out. */
export interface ScorePost {
	readonly name: string;
	readonly kills: number;
	/** The foes' hits to kill, summed (core/run `RunOver.worth`). */
	readonly worth: number;
	/** The run's sim clock at the end, ms. */
	readonly ms: number;
	/** The wave it ended on, 1 the first. */
	readonly wave: number;
	/** The build it was played on (the menu's label), for the record. */
	readonly build: string;
}

/** One line of the board, as the relay keeps it. */
export interface BoardEntry {
	readonly id: string;
	readonly name: string;
	readonly score: number;
	readonly kills: number;
	readonly ms: number;
	readonly wave: number;
	/** When it was posted, ISO 8601, the relay's clock. */
	readonly date: string;
	readonly build: string;
}

/** What the menu reads: the top 10, and the score to beat to make the top 100. */
export interface BoardView {
	readonly top: readonly BoardEntry[];
	/** The 100th score; null while the board has room, so any score above 0 makes it. */
	readonly floor: number | null;
}

/** Why the relay refuses a post: the name's reason, or a run the game cannot make. */
export type PostRefusal = NameRefusal | 'kills' | 'pace' | 'worth' | 'wave';

export function isScorePost(_x: unknown): _x is ScorePost {
	return false;
}

export function killsMost(_wave: number): number {
	return 0;
}

export function postRefusal(_post: ScorePost): PostRefusal | null {
	return null;
}

export function placeOnBoard(
	entries: readonly BoardEntry[],
	_entry: BoardEntry
): { readonly entries: readonly BoardEntry[]; readonly rank: number | null } {
	return { entries, rank: null };
}

export function boardView(_entries: readonly BoardEntry[]): BoardView {
	return { top: [], floor: 0 };
}

export function makesBoard(_score: number, _view: BoardView | null): boolean {
	return false;
}

export function scoresUrl(_ws: string): string {
	return '';
}
