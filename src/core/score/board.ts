/**
 * The shared high-score board (#1589, Slice 3): what a page posts at a run's
 * end, the checks the relay makes before it keeps it, and the board itself,
 * the top 100, of which the ESC menu shows the top 10. Pure core: the relay
 * (src/server/scores) and the page (ui/settings/hiscores) run the same code.
 */
import { ARRIVAL } from '../arrival/arrival';
import { DOORS } from '../arrival/doors';
import { TIERS } from '../combat/damage';
import {
	EARTH_WAVES,
	enforcerCount,
	greenCount,
	invidCount,
	pinkCount,
	soldierCount,
	trooperCount
} from '../earth/waveCounts';
import { RAID } from '../waves/raid';
import { WAVES, waveFoes, type Waves } from '../waves/waves';
import { nameRefusal, type NameRefusal } from './vulgar';

/** The boards there are: Macross City's, Earth's (#2906), and Fastest runs (#3750). */
export type BoardList = 'city' | 'earth' | 'speed';

/** How many the relay keeps, how many the menu shows, a build label's most characters. */
export const BOARD = { keep: 100, show: 10, buildMost: 40 } as const;

/**
 * The light anti-cheat (#1589, friend-scale): a run averages at most one kill
 * every `msPerKill` (two a second, far past any honest run, which waits out a
 * quiet and a rumble between waves), and ends by wave `waveMost`.
 */
export const CHECKS = { msPerKill: 500, waveMost: 10_000 } as const;

/** What a page posts at a run's end. The score is never sent: the relay works it out. */
export interface ScorePost {
	readonly name: string;
	readonly kills: number;
	/** How many of them were Invid Scouts (#3417). Absent from a page before them: `scoutsIn`. */
	readonly scouts?: number;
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

const whole = (x: unknown, least: number): x is number =>
	typeof x === 'number' && Number.isInteger(x) && x >= least;
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** A post as it arrives: the fields' types and ranges. The rules are `postRefusal`. */
export function isScorePost(x: unknown): x is ScorePost {
	if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
	const p = x as Record<string, unknown>;
	return (
		typeof p['name'] === 'string' &&
		p['name'].length <= 64 &&
		whole(p['kills'], 0) &&
		(p['scouts'] === undefined || whole(p['scouts'], 0)) &&
		finite(p['worth']) &&
		finite(p['ms']) &&
		whole(p['wave'], 1) &&
		typeof p['build'] === 'string' &&
		p['build'].length <= BOARD.buildMost
	);
}

/** A board line as it is kept: for reading the store back and the page reading the relay. */
export function isBoardEntry(x: unknown): x is BoardEntry {
	if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
	const e = x as Record<string, unknown>;
	return (
		typeof e['id'] === 'string' &&
		typeof e['name'] === 'string' &&
		whole(e['score'], 0) &&
		whole(e['kills'], 0) &&
		finite(e['ms']) &&
		whole(e['wave'], 1) &&
		typeof e['date'] === 'string' &&
		typeof e['build'] === 'string'
	);
}

/** A board as the relay sends it. */
export function isBoardView(x: unknown): x is BoardView {
	if (!x || typeof x !== 'object') return false;
	const v = x as Record<string, unknown>;
	return (
		Array.isArray(v['top']) &&
		v['top'].every(isBoardEntry) &&
		(v['floor'] === null || whole(v['floor'], 0))
	);
}

/** The name as it is kept: the page's tidy (ui/hud/nameEntry), spaces squeezed and trimmed. */
export function tidyName(raw: string): string {
	return raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
}

/** Endless waves, for counting their foes: the seed only orders them, never how many. */
const COUNTED: Waves = {
	index: 0,
	phase: 'fighting',
	phaseMs: 0,
	escorts: [],
	endless: { seed: 0 }
};

/**
 * The most foes the waves spawn through wave `wave` (1 the first): each
 * wave's count (core/waves `waveFoes`, up to the cap; on Earth, earth/waveCounts,
 * past the city's three, which a run that continued there brings along, #2907).
 * Every kill is one of them.
 */
export function killsMost(wave: number, list: BoardList = 'city'): number {
	if (list === 'earth' || list === 'speed') return carriedMost() + scoutsMost(wave);
	const n = Math.max(0, Math.floor(wave));
	let most = 0;
	for (let i = 0; i < n; i++) most += waveFoes(WAVES, i, COUNTED).length;
	return most;
}

/** The most a run brings with it from the city (#2907): all of its three waves. */
const carriedMost = () => killsMost(WAVES.lineup.length);

/** The most Invid Earth's waves send through wave `wave` (1 the first). */
function scoutsMost(wave: number): number {
	let most = 0;
	for (let i = 0; i < Math.floor(wave); i++) most += invidCount(i);
	return most;
}

/** The most Soldiers (#3424), Shock Troopers (#3425), Enforcers (#3426) and Royal Command Battloids (#3432) among them: each is counted as any foe is. */
function biggerMost(wave: number): number {
	let most = 0;
	for (let i = 0; i < Math.floor(wave); i++)
		most += soldierCount(i) + trooperCount(i) + enforcerCount(i) + pinkCount(i) + greenCount(i);
	return most;
}

/**
 * How many of a post's kills were Scouts (#3417), each worth less (./score). A
 * page from before it could say sends none: on Earth's board, as many as its waves had.
 */
export function scoutsIn(post: ScorePost, list: BoardList = 'city'): number {
	if (post.scouts !== undefined) return post.scouts;
	return list === 'city' ? 0 : Math.min(post.kills, scoutsMost(post.wave));
}

/** Whether a run that got as far as `post` says could have brought down what it says. */
function killsHold(post: ScorePost, list: BoardList): boolean {
	const scouts = scoutsIn(post, list);
	const others = post.kills - scouts;
	if (others < 0) return false;
	if (list === 'city') return !scouts && others <= killsMost(post.wave);
	if (list === 'speed')
		return (
			post.kills === carriedMost() + scoutsMost(EARTH_WAVES) && scouts === scoutsMost(EARTH_WAVES)
		);
	return (
		post.kills <= killsMost(post.wave, list) &&
		scouts <= scoutsMost(post.wave) &&
		others <= carriedMost() + biggerMost(post.wave)
	);
}

/**
 * Least honest time (ms) for a finished full-game speedrun through Macross City
 * and Earth (#3750), worked out from the waves' own unskippable fixed waits:
 * arrival descent into the city, each city wave's rumble and breach delay,
 * city victory hold, plus minimum kill pace across all required foes.
 * Lulls (quietMs) can be skipped with Ready and Earth's opening is off the clock.
 */
export function speedLeastMs(): number {
	const cityTransitions = Math.max(0, WAVES.lineup.length - 1);
	const arrivalMs = Math.floor((ARRIVAL.length / ARRIVAL.speed[1]) * 1000);
	const breachDelayMs = Math.min(RAID.blastMs, DOORS.openMs);
	const fixedWaitsMs =
		arrivalMs + cityTransitions * (WAVES.rumbleMs + breachDelayMs) + WAVES.victoryMs;
	const kills = carriedMost() + scoutsMost(EARTH_WAVES);
	return fixedWaitsMs + kills * CHECKS.msPerKill;
}

/** Why the relay won't keep a post, or null: the name first, then a run the game cannot make. */
export function postRefusal(post: ScorePost, list: BoardList = 'city'): PostRefusal | null {
	const name = nameRefusal(tidyName(post.name));
	if (name) return name;
	if (list === 'speed') {
		if (post.wave !== EARTH_WAVES) return 'wave';
		if (!killsHold(post, list)) return 'kills';
		if (!(post.ms > 0) || post.ms < speedLeastMs()) return 'pace';
		if (post.worth < post.kills * TIERS.grunt) return 'worth';
		return null;
	}
	if (post.wave > CHECKS.waveMost) return 'wave';
	if (!killsHold(post, list)) return 'kills';
	if (!(post.ms > 0) || post.ms < post.kills * CHECKS.msPerKill) return 'pace';
	if (post.worth < post.kills * TIERS.grunt) return 'worth';
	return null;
}

/** Higher score first; of two equal, the earlier. */
function beforeScore(a: BoardEntry, b: BoardEntry): number {
	return b.score - a.score || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}

/** Fastest time first (#3750); of two equal, the earlier. */
function beforeSpeed(a: BoardEntry, b: BoardEntry): number {
	return a.ms - b.ms || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
}

const beforeFor = (list: BoardList) => (list === 'speed' ? beforeSpeed : beforeScore);

/** The board with `entry` on it, the top 100 kept, and the entry's rank (1 the top), null if it fell off. */
export function rankOnBoard(
	entries: readonly BoardEntry[],
	entry: BoardEntry,
	list: BoardList = 'city'
): { readonly entries: readonly BoardEntry[]; readonly rank: number | null } {
	const all = [...entries, entry].sort(beforeFor(list));
	const at = all.indexOf(entry);
	if (at >= BOARD.keep) return { entries, rank: null };
	return { entries: all.slice(0, BOARD.keep), rank: at + 1 };
}

/** What the menu reads: the top 10, and the 100th score (or ms on speed) once the board is full. */
export function boardView(entries: readonly BoardEntry[], list: BoardList = 'city'): BoardView {
	const sorted = [...entries].sort(beforeFor(list)).slice(0, BOARD.keep);
	const last = sorted.length >= BOARD.keep ? sorted[BOARD.keep - 1]! : null;
	return {
		top: sorted.slice(0, BOARD.show),
		floor: last ? (list === 'speed' ? Math.round(last.ms) : last.score) : null
	};
}

/** A score (or ms on speed) makes the top 100. Not knowing the board, the page may try. */
export function makesBoard(
	value: number,
	view: BoardView | null,
	list: BoardList = 'city'
): boolean {
	if (!(value > 0) || !Number.isFinite(value)) return false;
	if (!view || view.floor === null) return true;
	return list === 'speed' ? Math.round(value) < view.floor : value > view.floor;
}

/** Where `ms` would rank in `view.top` on Fastest runs (1..10), or null if outside top 10 (#3750). */
export function projectedRank(ms: number, view: BoardView | null): number | null {
	if (!view || !(ms > 0) || !Number.isFinite(ms)) return null;
	const rounded = Math.round(ms);
	let ahead = 0;
	for (const e of view.top) if (Math.round(e.ms) <= rounded) ahead++;
	return ahead < BOARD.show ? ahead + 1 : null;
}

/**
 * URL words allowed on a speedrun-eligible start (#3750): player control prefs,
 * Options > Graphics switches, the Earth continuation view toggle, and view-only
 * board/HUD words. Any start, wave, seed, debug, or `sim` switch disqualifies the run.
 */
const SPEEDRUN_ALLOWED_PARAMS = new Set([
	'pitch',
	'wheel',
	'touch',
	'shadows',
	'cityshadows',
	'bloom',
	'cityfilm',
	'shafts',
	'toearth',
	'scores',
	'fps',
	'meterbg',
	'glyphs'
]);

/** True when `search` has no start, wave, debug, or `sim` switch (#3750). */
export function cleanSpeedrunLink(search: string): boolean {
	for (const [param] of new URLSearchParams(search)) {
		if (!SPEEDRUN_ALLOWED_PARAMS.has(param.trim().toLowerCase())) return false;
	}
	return true;
}

/** True when a run over is eligible for the Fastest runs board (#3750). */
export function isSpeedrunEligible(input: {
	readonly fromNormalStart: boolean;
	readonly search: string;
	readonly multiplayer: boolean;
	readonly why: 'won' | 'mia' | 'quit';
	readonly endless: boolean;
	readonly wave: number;
}): boolean {
	return (
		input.fromNormalStart &&
		!input.multiplayer &&
		input.why === 'won' &&
		!input.endless &&
		input.wave === EARTH_WAVES &&
		cleanSpeedrunLink(input.search)
	);
}

/** The board's address on the multiplayer server (core/net/host): its origin over HTTP(S), at /scores. */
export function scoresUrl(ws: string): string {
	return `${ws.replace(/^ws/i, 'http').replace(/\/+$/, '')}/scores`;
}

/**
 * Where on the relay each board is, under /scores (#2906). A path of its own, not
 * a field in the post: a relay from before it answers 404, and never puts an
 * Earth run on the city's board.
 */
export const listPath = (list: BoardList): string => (list === 'city' ? '' : `/${list}`);
