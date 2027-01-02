/**
 * The shared high-score board on the page (#1589, Slice 3): the ESC menu's
 * High scores (the top 10, the player's own lines marked) and the post at a
 * run's end. Render only reads: it talks to the relay (src/server/scores),
 * never to the run. If the relay can't be reached, the menu says so.
 */
import {
	isBoardView,
	isSpeed,
	listPath,
	scoresUrl,
	type BoardList,
	type BoardView,
	type PostRefusal,
	type SpeedList,
	type ScorePost
} from '../../core/score/board';
import { runText, scoreText, timeText } from '../hud/nameEntry';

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

/** The menu's rows: ranked from 1, this device's best line marked. */
export function boardRows(
	view: BoardView,
	mine: ReadonlySet<string>,
	list: BoardList = 'city'
): BoardRow[] {
	let marked = false;
	return view.top.map((e, i) => {
		const own = !marked && mine.has(e.id);
		if (own) marked = true;
		return {
			rank: i + 1,
			name: e.name,
			score: isSpeed(list) ? timeText(e.ms) : scoreText(e.score),
			detail: isSpeed(list)
				? `Score ${scoreText(e.score)}`
				: `${runText(e.kills, e.ms)} · wave ${e.wave}`,
			mine: own
		};
	});
}

/** The board from the relay; null when it can't be reached, times out, or answers anything but a board. */
export async function fetchBoard(
	url: string,
	fetch: Fetch,
	timeoutMs?: number
): Promise<BoardView | null> {
	const abort = timeoutMs && timeoutMs > 0 ? new AbortController() : null;
	let timer: ReturnType<typeof setTimeout> | null = null;
	const read = async (): Promise<BoardView | null> => {
		try {
			const res = await fetch(url, { cache: 'no-store', ...(abort && { signal: abort.signal }) });
			if (!res.ok) return null;
			const view: unknown = await res.json();
			return isBoardView(view) ? view : null;
		} catch {
			return null;
		}
	};
	if (!abort) return read();
	try {
		const timedOut = new Promise<null>((resolve) => {
			timer = setTimeout(() => {
				abort.abort();
				resolve(null);
			}, timeoutMs);
		});
		return await Promise.race([read(), timedOut]);
	} finally {
		if (timer !== null) clearTimeout(timer);
	}
}

export type PostAnswer =
	| { readonly id: string; readonly rank: number | null; readonly view: BoardView }
	| { readonly refused: PostRefusal }
	| { readonly throttled: true };

const REFUSALS: readonly PostRefusal[] = [
	'empty',
	'long',
	'vulgar',
	'kills',
	'pace',
	'worth',
	'wave'
];

/** Posts a run's end: its line and rank, the relay's reason for refusing it, or null if it can't be reached. */
export async function postScore(
	url: string,
	post: ScorePost,
	fetch: Fetch
): Promise<PostAnswer | null> {
	try {
		const res = await fetch(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(post)
		});
		if (res.status === 429) return { throttled: true };
		const read = (await res.json()) as Record<string, unknown>;
		if (res.status === 400) {
			const why = read['refused'] as PostRefusal;
			return REFUSALS.includes(why) ? { refused: why } : null;
		}
		if (res.status !== 201 || typeof read['id'] !== 'string' || !isBoardView(read['view']))
			return null;
		const rank = typeof read['rank'] === 'number' ? read['rank'] : null;
		return { id: read['id'], rank, view: read['view'] };
	} catch {
		return null;
	}
}

/** Where this device keeps its own lines' ids. */
export interface MineStore {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

const MINE_KEY = 'robotech.hiscore.mine';
/** Where this device keeps its own best speedrun time, ms (#3750), of eight waves on Earth (#4358). */
export const BEST_SPEED_KEY = 'robotech.speed8.best';
/** ...and where its best of three is, from before: read, never written again. */
const BEST_KEYS: Readonly<Record<SpeedList, string>> = {
	speed8: BEST_SPEED_KEY,
	speed: 'robotech.speed.best'
};
/** The board keeps 100, so a device never needs more of its own. */
const MINE_MOST = 100;

/** This device's own best speedrun time in ms, or null if none stored (#3750). */
export function bestSpeedMs(store: MineStore | null, list: SpeedList = 'speed8'): number | null {
	try {
		const raw = store?.getItem(BEST_KEYS[list]);
		if (raw === null || raw === undefined) return null;
		const n = Number(raw);
		return Number.isInteger(n) && n > 0 ? n : null;
	} catch {
		return null;
	}
}

/** Keeps a finished speedrun time if faster than this device's previous best (#3750). */
export function recordBestSpeed(
	store: MineStore | null,
	ms: number
): { readonly best: number; readonly isNew: boolean } {
	const rounded = Math.max(1, Math.round(ms));
	const prev = bestSpeedMs(store);
	if (prev !== null && rounded >= prev) return { best: prev, isNew: false };
	try {
		store?.setItem(BEST_SPEED_KEY, String(rounded));
	} catch {
		// Private window: kept for this screen only.
	}
	return { best: rounded, isNew: true };
}

/** This device's own lines' ids; none with no storage. */
export function mineIds(store: MineStore | null): Set<string> {
	try {
		const read: unknown = JSON.parse(store?.getItem(MINE_KEY) ?? '[]');
		return new Set(Array.isArray(read) ? read.filter((x) => typeof x === 'string') : []);
	} catch {
		return new Set();
	}
}

/** Keeps a posted line's id as this device's, the newest 100. */
export function rememberMine(store: MineStore | null, id: string): void {
	if (!store) return;
	const ids = [...mineIds(store), id].slice(-MINE_MOST);
	try {
		store.setItem(MINE_KEY, JSON.stringify(ids));
	} catch {
		// No storage (a private window): the line isn't marked next time.
	}
}

/**
 * Where the page finds the board (#1589): the multiplayer server's address
 * over HTTP(S) (core/net/host `mpServerUrl`, passed in as `relay`). `view`:
 * `?scores=off` turns the board off (shots and the visual check, which must
 * not reach the network); `?scores=<http(s) url>` points it elsewhere. `list`:
 * Earth's runs have a board of their own (#2906).
 */
export function pickScoresUrl(
	search: string,
	relay: string,
	list: BoardList = 'city'
): string | null {
	const raw = new URLSearchParams(search).get('scores')?.trim() ?? '';
	if (/^(off|0|false)$/i.test(raw)) return null;
	return (/^https?:\/\/[^\s/]+/i.test(raw) ? raw : scoresUrl(relay)) + listPath(list);
}

/** The page's storage, or null in a private window that refuses it. */
export function pageStore(): MineStore | null {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

const STATUS = {
	loading: 'Loading…',
	down: "The board can't be reached right now. Try again later",
	off: 'The board is off (?scores=off)',
	empty: 'No scores yet. End a run with a kill to be the first',
	emptySpeed: 'No fastest runs yet. Finish City Section 2 and Earth to be the first',
	emptyThree: 'No times from when Earth was three waves long'
} as const;

/** Status copy shared with the title's Top scores panel (#4496). */
export const SCORE_STATUS = STATUS;

/** What a board with nobody on it says. */
export const EMPTY_BOARD: Readonly<Record<BoardList, string>> = {
	city: STATUS.empty,
	earth: STATUS.empty,
	speed8: STATUS.emptySpeed,
	speed: STATUS.emptyThree
};

/** The four boards and their tab labels, in display order (#1589, #3750, #4358, #4496). */
export const BOARD_TABS: readonly { readonly id: BoardList; readonly label: string }[] = [
	{ id: 'city', label: 'City Section 2' },
	{ id: 'earth', label: 'Earth' },
	{ id: 'speed8', label: 'Fastest runs' },
	{ id: 'speed', label: 'Fastest, 3 waves' }
];

export type HiscoresSource =
	| string
	| null
	| { readonly urls: Readonly<Record<BoardList, string | null>>; readonly initial?: BoardList };

export const BOARDS: readonly BoardList[] = BOARD_TABS.map((t) => t.id);

/** This device's own best line for a speed board, or null when none applies. */
export function formatDeviceBest(
	which: BoardList,
	store: MineStore | null = pageStore()
): string | null {
	if (!isSpeed(which)) return null;
	const best = bestSpeedMs(store, which);
	return best === null ? null : `Your best: ${timeText(best)}`;
}

/** Populates `list` with the ranked top-10 rows for `view`, marking this device's best line. Returns row count. */
export function renderBoardRows(
	list: HTMLOListElement,
	view: BoardView,
	which: BoardList,
	mine: ReadonlySet<string> = mineIds(pageStore())
): number {
	const rows = boardRows(view, mine, which);
	if (!rows.length) {
		list.replaceChildren();
		return 0;
	}
	list.replaceChildren(
		...rows.map((row) => {
			const item = document.createElement('li');
			if (row.mine) item.className = 'mine';
			const name = document.createElement('span');
			name.className = 'hiscore-name';
			name.textContent = row.mine ? `${row.name} (you)` : row.name;
			const score = document.createElement('b');
			score.textContent = row.score;
			const detail = document.createElement('small');
			detail.textContent = row.detail;
			item.append(name, ' ', score, ' ', detail);
			return item;
		})
	);
	return rows.length;
}

/**
 * The ESC menu's High scores (#1589, #3750): a button that shows the top 10
 * across City Section 2, Earth, Fastest runs, and those of the three-wave run
 * Earth had before (#4358), asked of the relay each time
 * it opens, this device's best line marked. Fastest runs also shows this device's
 * own best time whether or not the relay can be reached. Folded whenever the menu opens.
 */
export function mountHiscores(dialog: HTMLElement, source: HiscoresSource, fetch: Fetch) {
	const urls: Readonly<Record<BoardList, string | null>> =
		typeof source === 'object' && source !== null
			? source.urls
			: { city: source, earth: source, speed: source, speed8: source };
	const initial: BoardList =
		typeof source === 'object' && source !== null ? (source.initial ?? 'city') : 'city';

	const button = dialog.querySelector<HTMLButtonElement>('#hiscores-show')!;
	const board = dialog.querySelector<HTMLElement>('#hiscores-board')!;
	const bestEl = board.querySelector<HTMLElement>('#hiscores-best');
	const status = board.querySelector<HTMLElement>('#hiscores-status')!;
	const list = board.querySelector<HTMLOListElement>('#hiscores-list')!;
	const tabs = [...board.querySelectorAll<HTMLButtonElement>('[data-board]')];
	let active: BoardList = initial;
	let asked = 0;

	function renderBest() {
		if (!bestEl) return;
		const text = formatDeviceBest(active);
		if (text === null) {
			bestEl.hidden = true;
			bestEl.textContent = '';
			return;
		}
		bestEl.textContent = text;
		bestEl.hidden = false;
	}

	function renderTabs() {
		for (const tab of tabs) {
			const selected = tab.dataset['board'] === active;
			tab.setAttribute('aria-selected', String(selected));
		}
	}

	function say(text: string) {
		status.textContent = text;
		status.hidden = false;
		list.replaceChildren();
		list.hidden = true;
	}
	function show(view: BoardView, which: BoardList) {
		if (!renderBoardRows(list, view, which)) return say(EMPTY_BOARD[which]);
		status.hidden = true;
		list.hidden = false;
	}
	async function load() {
		const which = active;
		renderBest();
		const url = urls[which];
		if (!url) return say(STATUS.off);
		const mine = ++asked;
		say(STATUS.loading);
		const view = await fetchBoard(url, fetch);
		if (mine !== asked || board.hidden || which !== active) return;
		if (view) show(view, which);
		else say(STATUS.down);
	}
	function select(next: BoardList) {
		active = next;
		renderTabs();
		if (!board.hidden) void load();
		else renderBest();
	}
	for (const tab of tabs) {
		const id = tab.dataset['board'] as BoardList | undefined;
		if (!id || !BOARDS.includes(id)) continue;
		tab.addEventListener('click', () => select(id));
		// eslint-disable-next-line robotech/input-through-presses -- menu tablist navigation stays in dialog
		tab.addEventListener('keydown', (event) => {
			if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
			event.preventDefault();
			const at = tabs.indexOf(tab);
			const nextTab =
				tabs[(at + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
			const nextId = nextTab?.dataset['board'] as BoardList | undefined;
			if (nextTab && nextId) {
				nextTab.focus();
				select(nextId);
			}
		});
	}
	function fold() {
		asked++;
		active = initial;
		renderTabs();
		renderBest();
		board.hidden = true;
		button.setAttribute('aria-expanded', 'false');
		button.textContent = 'Show the top 10';
	}
	button.addEventListener('click', () => {
		if (!board.hidden) return fold();
		board.hidden = false;
		button.setAttribute('aria-expanded', 'true');
		button.textContent = 'Hide the top 10';
		renderTabs();
		void load();
	});
	fold();
	return { fold };
}
