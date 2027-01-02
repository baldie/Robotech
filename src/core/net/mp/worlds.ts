/**
 * Multiplayer phase 2, slice 1 (#2213; on for everyone since #2258): the title's
 * server list and what it says (#4495), `GET /worlds` fetching (2 s limit),
 * `robotech.name` storage, and colour-fallback wording.
 */
import { MULTIPLAYER_OFFLINE } from '../host';
import { SEAT_COLOURS } from './colour';
import type { Refusal, SeatId, WorldBiome } from './messages';

export const NAME_STORAGE_KEY = 'robotech.name';
export const WORLDS_TIMEOUT_MS = 2000;
/** The limit is waited out in this many parts (`fetchWorlds`). */
const TIMEOUT_WAITS = 10;
/** A world nobody is in closes after 60 s (§5), its lobby or its game. */
export const EMPTY_CLOSE_MS = 60_000;

/** A world as far as closing it goes. */
export interface IdleWorld {
	readonly id: string;
	/** Seated, or their seat kept for them. */
	readonly seated: number;
	readonly emptySince: number | null;
}

/**
 * The worlds to close now: those nobody has been in for `emptyCloseMs`. None is
 * kept open for nobody (#4494): a new one is an offer until somebody asks for it.
 */
export function worldsToClose(
	worlds: readonly IdleWorld[],
	now: number,
	emptyCloseMs: number = EMPTY_CLOSE_MS
): readonly string[] {
	return worlds
		.filter((w) => !w.seated && w.emptySince !== null && now - w.emptySince >= emptyCloseMs)
		.map((w) => w.id);
}

/** Orders worlds: lowest wave first, then most players, then oldest (§5). */
export function sortWorlds<
	T extends {
		readonly id: string;
		readonly wave: number;
		readonly playing: number;
		readonly createdAt?: number;
	}
>(worlds: readonly T[]): T[] {
	return [...worlds].sort((a, b) => {
		if (a.wave !== b.wave) return a.wave - b.wave;
		if (a.playing !== b.playing) return b.playing - a.playing;
		const ca = a.createdAt ?? 0;
		const cb = b.createdAt ?? 0;
		if (ca !== cb) return ca - cb;
		return a.id.localeCompare(b.id);
	});
}

/** Median of finite non-negative ping samples in ms, or null if none. */
export function medianPing(samples: readonly number[]): number | null {
	const valid = samples.filter((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0);
	if (valid.length === 0) return null;
	valid.sort((a, b) => a - b);
	const mid = Math.floor(valid.length / 2);
	if (valid.length % 2 === 1) return Math.round(valid[mid]!);
	return Math.round((valid[mid - 1]! + valid[mid]!) / 2);
}

/** Reads `?world=<id>` from a query string; returns null if absent or empty. */
export function pickWorldParam(search: string): string | null {
	const val = new URLSearchParams(search).get('world')?.trim();
	return val ? val : null;
}

export interface WorldInfo {
	readonly id: string;
	readonly biome: string;
	readonly wave: number;
	readonly playing: number;
	readonly seats: number;
	readonly taken: readonly string[];
	/** Seats, counted in `playing`, kept for players whose connection is gone (#4429). */
	readonly held?: readonly SeatId[];
	readonly createdAt?: number;
	/** Still in its lobby (#4494): a player goes straight there. */
	readonly lobby?: boolean;
}

/** A world the server would open for whoever asks (#4494): nothing runs until somebody does. */
export interface WorldOffer {
	readonly biome: string;
	/** What to ask for; absent, it cannot be yet. */
	readonly create?: WorldBiome;
}

/** The seat this tab last had, and the world it is in (#4429). */
export interface OwnSeat {
	readonly world: string;
	readonly seat: SeatId;
}

export interface WorldsResponse {
	readonly worlds: readonly WorldInfo[];
	readonly playing: number;
	/** New worlds to be had (#4494). */
	readonly offers?: readonly WorldOffer[];
}

export type WorldsRowState =
	| { readonly kind: 'waking' }
	| { readonly kind: 'offline' }
	| {
			readonly kind: 'ready';
			readonly worlds: readonly WorldInfo[];
			readonly pingMs: number | null;
			readonly offers?: readonly WorldOffer[];
	  };

/** The title's list as it stands, and how many answers in a row have been missed. */
export interface WorldsRow {
	readonly state: WorldsRowState;
	readonly missed: number;
}

export interface WorldButtonView {
	readonly world: WorldInfo;
	readonly label: string;
	readonly full: boolean;
}

/** What the title says under Multiplayer (#4495): always there, whatever the server does. */
export interface WorldsRowView {
	/** No answer yet: the spinner turns. */
	readonly looking: boolean;
	readonly label: string;
	readonly buttons: readonly WorldButtonView[];
	/** Start a new server can be pressed. */
	readonly canStart: boolean;
	/** What it then asks: where. One with nothing to create cannot be picked. */
	readonly biomes: readonly { readonly label: string; readonly create: WorldBiome | null }[];
}

/** Whether `world` is keeping this tab's own seat (#4429): its token gets it back, full or not. */
function keepsSeat(world: WorldInfo, own: OwnSeat | null): boolean {
	return own !== null && own.world === world.id && !!world.held?.includes(own.seat);
}

/**
 * Formats one world button: biome, wave (or that it has not started, #4494), players `n/8`, and ping (or `full` and
 * a lock, or that the seat kept in a full world is this tab's own, #4429).
 */
export function formatWorldButton(
	world: WorldInfo,
	pingMs: number | null,
	own: OwnSeat | null = null
): string {
	const stage = world.lobby ? 'In lobby' : `wave ${world.wave}`;
	const base = `${world.biome} · ${stage} · ${world.playing}/${world.seats}`;
	if (world.playing >= world.seats)
		return keepsSeat(world, own) ? `${base} · your seat is held` : `${base} · full 🔒`;
	return pingMs === null ? base : `${base} · ${Math.round(pingMs)} ms`;
}

/** Derives the title's list for every state (§6.1). */
export function worldsRowView(state: WorldsRowState, own: OwnSeat | null = null): WorldsRowView {
	const { worlds, pingMs, offers } =
		state.kind === 'ready' ? state : { worlds: [], pingMs: null, offers: undefined };
	return {
		looking: state.kind === 'waking',
		label: state.kind === 'offline' ? MULTIPLAYER_OFFLINE : 'Multiplayer',
		buttons: sortWorlds(worlds).map((world) => ({
			world,
			label: formatWorldButton(world, pingMs, own),
			full: world.playing >= world.seats && !keepsSeat(world, own)
		})),
		canStart: !!offers?.some((o) => o.create),
		biomes: (offers ?? []).map(({ biome, create }) => ({
			label: `${biome} · ${create ? 'wave 1' : 'Coming soon'}`,
			create: create ?? null
		}))
	};
}

/** What the join window says when the server turns a join down, and the ways on it offers. */
export interface RefusalNotice {
	readonly message: string;
	readonly retry?: boolean;
	readonly singlePlayer?: boolean;
	readonly reload?: boolean;
}

/**
 * The server answered, so none of these says it cannot be reached (#3023). A
 * world is `gone` when the last player left it a minute ago (`EMPTY_CLOSE_MS`)
 * with this window still open; the title behind it lists the next one.
 */
export function refusalNotice(why: Refusal): RefusalNotice {
	switch (why) {
		case 'full':
			return { message: 'That world just filled.' };
		case 'gone':
			return { message: 'That world has closed. Go back to pick another.' };
		case 'busy':
			return {
				message: "The server can't open that world right now. Try again in a minute.",
				retry: true,
				singlePlayer: true
			};
		case 'version':
			return { message: 'A new version is out.', reload: true };
		case 'cap':
			return { message: 'All servers are busy. Join one, or try again soon.' };
	}
}

/** Converts a `ws://` or `wss://` server URL to its `http://` or `https://` origin. */
export function mpHttpUrl(wsUrl: string): string {
	return wsUrl.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:').replace(/\/+$/, '');
}

export type FetchWorldsResult =
	| { readonly ok: true; readonly data: WorldsResponse; readonly pingMs: number }
	| { readonly ok: false; readonly reason: 'timeout' | 'offline' };

export interface FetchWorldsOptions {
	readonly timeoutMs?: number;
	/** The shared worlds (#2434) in place of the relay's. */
	readonly shared?: boolean;
	/** Of the shared worlds, those the Intruders come in (#3030). */
	readonly waves?: boolean;
	readonly fetchImpl?: typeof fetch;
	readonly now?: () => number;
}

function isWorldInfo(x: unknown): x is WorldInfo {
	if (!x || typeof x !== 'object') return false;
	const o = x as Record<string, unknown>;
	return (
		typeof o['id'] === 'string' &&
		typeof o['playing'] === 'number' &&
		typeof o['seats'] === 'number'
	);
}

/** An offer off the wire: one of a kind this page cannot ask for is coming soon to it. */
function offerOf(x: unknown): WorldOffer[] {
	if (!x || typeof x !== 'object') return [];
	const { biome, create } = x as Record<string, unknown>;
	if (typeof biome !== 'string' || !biome) return [];
	return [{ biome, ...(create === 'city' ? { create } : {}) }];
}

/** Fetches `GET /worlds` with a 2 s limit (longer on a page too slow to read it), never throwing. */
export async function fetchWorlds(
	wsUrl: string,
	options: FetchWorldsOptions = {}
): Promise<FetchWorldsResult> {
	const timeoutMs = options.timeoutMs ?? WORLDS_TIMEOUT_MS;
	const fetchImpl = options.fetchImpl ?? globalThis.fetch;
	const now = options.now ?? (() => 0);
	const controller = new AbortController();
	let timedOut = false;
	// Counted in short waits, not one: a page that draws a frame a second gets to read an
	// answer that has come before it gives up on it. On any other page they are the limit.
	let waits = TIMEOUT_WAITS;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const wait = () => {
		if (waits-- > 0) return void (timer = setTimeout(wait, timeoutMs / TIMEOUT_WAITS));
		timedOut = true;
		controller.abort();
	};
	wait();
	const start = now();
	// `lobby` (#4494): this page knows what a lobby is. One from before is listed something to be told of the new version by.
	const query = !options.shared ? '' : options.waves ? '?shared=1&waves=1&lobby=1' : '?shared=1';
	try {
		const res = await fetchImpl(`${mpHttpUrl(wsUrl)}/worlds${query}`, {
			method: 'GET',
			signal: controller.signal
		});
		if (!res.ok) return { ok: false, reason: 'offline' };
		const raw = (await res.json()) as Record<string, unknown>;
		const pingMs = Math.max(0, Math.round(now() - start));
		const rawWorlds = Array.isArray(raw['worlds']) ? raw['worlds'] : [];
		const worlds: WorldInfo[] = rawWorlds.filter(isWorldInfo).map((w) => ({
			id: w.id,
			biome: typeof w.biome === 'string' && w.biome ? w.biome : 'City',
			wave: typeof w.wave === 'number' && Number.isFinite(w.wave) ? w.wave : 1,
			playing: w.playing,
			seats: w.seats,
			taken: Array.isArray(w.taken)
				? w.taken.filter((c): c is string => typeof c === 'string')
				: [],
			...(Array.isArray(w.held)
				? { held: w.held.filter((s): s is SeatId => typeof s === 'number') }
				: {}),
			...(typeof w.createdAt === 'number' && Number.isFinite(w.createdAt)
				? { createdAt: w.createdAt }
				: {}),
			...(w.lobby === true ? { lobby: true } : {})
		}));
		const offers = Array.isArray(raw['offers']) ? raw['offers'].flatMap(offerOf) : [];
		const playing =
			typeof raw['playing'] === 'number'
				? raw['playing']
				: worlds.reduce((sum, w) => sum + w.playing, 0);
		return { ok: true, data: { worlds, playing, ...(offers.length ? { offers } : {}) }, pingMs };
	} catch {
		return { ok: false, reason: timedOut ? 'timeout' : 'offline' };
	} finally {
		clearTimeout(timer);
	}
}

/** `sessionStorage` key for the seat the reconnect token (./client) is for (#4429). */
const SEAT_STORAGE_KEY = 'robotech.mp.seat';

/** The seat this tab last had; null if none, or storage is blocked. */
export function loadOwnSeat(store: NameStore | null | undefined): OwnSeat | null {
	try {
		const o = JSON.parse(store?.getItem(SEAT_STORAGE_KEY) ?? 'null') as Partial<OwnSeat> | null;
		return typeof o?.world === 'string' && typeof o.seat === 'number'
			? { world: o.world, seat: o.seat }
			: null;
	} catch {
		return null;
	}
}

/** Keeps the seat just given; storage that throws is ignored. */
export function saveOwnSeat(store: NameStore | null | undefined, own: OwnSeat): void {
	try {
		store?.setItem(SEAT_STORAGE_KEY, JSON.stringify(own));
	} catch {
		// Private mode or blocked storage: ignore.
	}
}

type NameStore = Pick<Storage, 'getItem' | 'setItem'>;

/** Reads `robotech.name` from storage; storage that throws is ignored. */
export function loadSavedName(store: NameStore | null | undefined): string {
	try {
		return store?.getItem(NAME_STORAGE_KEY) ?? '';
	} catch {
		return '';
	}
}

/** Saves `robotech.name` to storage; storage that throws is ignored. */
export function saveName(store: NameStore | null | undefined, name: string): void {
	try {
		store?.setItem(NAME_STORAGE_KEY, name);
	} catch {
		// Private mode or blocked storage: ignore.
	}
}

/** Human-readable name for a seat colour hex (e.g. "Blue"). */
export function colourName(hex: string): string {
	const found = SEAT_COLOURS.find((c) => c.hex.toLowerCase() === hex.toLowerCase());
	if (!found) return hex;
	return found.name.charAt(0).toUpperCase() + found.name.slice(1);
}

/** Notice shown when a picked colour was taken meanwhile; null if the pick was granted or absent. */
export function colourNotice(wanted: string | null, assigned: string): string | null {
	if (!wanted || wanted.toLowerCase() === assigned.toLowerCase()) return null;
	return `${colourName(wanted)} was taken: you're ${colourName(assigned)}`;
}

/**
 * The list's state from one `GET /worlds` answer (#2258): any failure, refused or
 * timed out, is `offline`; `pingMs` is the socket ping once measured, else the
 * fetch's own round trip.
 */
export function rowStateFrom(res: FetchWorldsResult, pingMs: number | null): WorldsRowState {
	if (!res.ok) return { kind: 'offline' };
	const { worlds, offers } = res.data;
	return { kind: 'ready', worlds, pingMs: pingMs ?? res.pingMs, ...(offers ? { offers } : {}) };
}

/** So many answers missed in a row and the server is out of reach. */
const OFFLINE_AFTER = 2;

/**
 * The list after one more answer, or none (#4495). A single miss leaves it as it
 * was: on a slow connection, or a server waking up, the first answer is often late,
 * and a list that blinks out between two presses cannot be chosen from.
 */
export function nextRow(row: WorldsRow, res: FetchWorldsResult, pingMs: number | null): WorldsRow {
	const missed = res.ok ? 0 : row.missed + 1;
	return {
		state: missed > 0 && missed < OFFLINE_AFTER ? row.state : rowStateFrom(res, pingMs),
		missed
	};
}
