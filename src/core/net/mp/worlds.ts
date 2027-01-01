/**
 * Multiplayer phase 2, slice 1 (#2213; on for everyone since #2258): the title's
 * world row data and quiet states, `GET /worlds` fetching (2 s limit),
 * `robotech.name` storage, and colour-fallback wording.
 */
import { SEAT_COLOURS } from './colour';
import type { Refusal, SeatId, WorldBiome } from './messages';

export const NAME_STORAGE_KEY = 'robotech.name';
export const WORLDS_TIMEOUT_MS = 2000;
/** Fresh-world threshold (David: "around wave 5", §5): wave 5 or lower with a free seat. */
export const FRESH_WAVE_MAX = 5;
/** An empty world that is not the only fresh one closes after 60 s (§5). */
export const EMPTY_CLOSE_MS = 60_000;

export interface DirectoryWorld {
	readonly id: string;
	readonly biome: string;
	readonly wave: number;
	readonly playing: number;
	readonly held: number;
	readonly seats: number;
	readonly createdAt: number;
	readonly emptySince: number | null;
}

export interface DirectoryDecision {
	readonly open: boolean;
	readonly close: readonly string[];
}

export function isFreshWorld(w: Pick<DirectoryWorld, 'wave' | 'playing' | 'seats'>): boolean {
	return w.wave <= FRESH_WAVE_MAX && w.playing < w.seats;
}

export function isEmptyWorld(w: Pick<DirectoryWorld, 'playing' | 'held'>): boolean {
	return w.playing === 0 && w.held === 0;
}

/**
 * Pure directory rule (§5, #2214):
 * - If no world is fresh (wave <= FRESH_WAVE_MAX with a free seat), open one at wave 1.
 * - If more than one world is empty, close the extras immediately (keeping the oldest fresh empty one).
 * - An empty world that is not the only fresh one closes after EMPTY_CLOSE_MS (60 s).
 * - A world with held seats is not empty and does not close.
 */
export function reconcileDirectory(
	worlds: readonly DirectoryWorld[],
	now: number,
	emptyCloseMs: number = EMPTY_CLOSE_MS
): DirectoryDecision {
	const closeSet = new Set<string>();
	const freshIds = new Set(worlds.filter(isFreshWorld).map((w) => w.id));
	const emptyWorlds = worlds.filter(isEmptyWorld);

	// 1. If more than one world is empty, close the extras (keep the best single empty world: fresh first, then oldest).
	if (emptyWorlds.length > 1) {
		const ordered = [...emptyWorlds].sort((a, b) => {
			const af = isFreshWorld(a) ? 0 : 1;
			const bf = isFreshWorld(b) ? 0 : 1;
			if (af !== bf) return af - bf;
			if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
			return a.id.localeCompare(b.id);
		});
		for (const extra of ordered.slice(1)) {
			closeSet.add(extra.id);
			freshIds.delete(extra.id);
		}
	}

	// 2. Any remaining empty world that is NOT the only fresh one closes after emptyCloseMs.
	for (const w of emptyWorlds) {
		if (closeSet.has(w.id)) continue;
		const isOnlyFresh = freshIds.size === 1 && freshIds.has(w.id);
		if (isOnlyFresh) continue;
		if (w.emptySince !== null && now - w.emptySince >= emptyCloseMs) {
			closeSet.add(w.id);
			freshIds.delete(w.id);
		}
	}

	return {
		open: freshIds.size === 0,
		close: [...closeSet]
	};
}

/** A world as far as closing it goes. */
export interface IdleWorld {
	readonly id: string;
	/** Seated, or their seat kept for them. */
	readonly seated: number;
	readonly emptySince: number | null;
}

/** The worlds to close now (#4494). */
export function worldsToClose(
	_worlds: readonly IdleWorld[],
	_now: number,
	_emptyCloseMs: number = EMPTY_CLOSE_MS
): readonly string[] {
	return [];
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
	| { readonly kind: 'empty' }
	| {
			readonly kind: 'ready';
			readonly playing: number;
			readonly worlds: readonly WorldInfo[];
			readonly pingMs: number | null;
			readonly offers?: readonly WorldOffer[];
	  };

export interface WorldButtonView {
	readonly world: WorldInfo;
	readonly label: string;
	readonly full: boolean;
}

export interface WorldsRowView {
	/**
	 * True until the relay answers, and whenever it cannot be reached (#2258): every
	 * visitor's title contacts it, so a slow or down relay shows nothing at all.
	 */
	readonly hidden: boolean;
	readonly heading: string;
	readonly buttons: readonly WorldButtonView[];
	/** The new-world buttons, after the worlds (#4494). */
	readonly offers?: readonly { readonly label: string; readonly create: WorldBiome | null }[];
}

/** Whether `world` is keeping this tab's own seat (#4429): its token gets it back, full or not. */
function keepsSeat(world: WorldInfo, own: OwnSeat | null): boolean {
	return own !== null && own.world === world.id && !!world.held?.includes(own.seat);
}

/**
 * Formats one world button: biome, wave, players `n/8`, and ping (or `full` and
 * a lock, or that the seat kept in a full world is this tab's own, #4429).
 */
export function formatWorldButton(
	world: WorldInfo,
	pingMs: number | null,
	own: OwnSeat | null = null
): string {
	const base = `${world.biome} · wave ${world.wave} · ${world.playing}/${world.seats}`;
	if (world.playing >= world.seats)
		return keepsSeat(world, own) ? `${base} · your seat is held` : `${base} · full 🔒`;
	return pingMs === null ? base : `${base} · ${Math.round(pingMs)} ms`;
}

/** Derives the title row's concise heading and buttons for every state (§6.1). */
export function worldsRowView(state: WorldsRowState, own: OwnSeat | null = null): WorldsRowView {
	switch (state.kind) {
		case 'waking':
			return { hidden: true, heading: 'MULTIPLAYER · waking up…', buttons: [] };
		case 'offline':
			return { hidden: true, heading: 'Multiplayer offline', buttons: [] };
		case 'empty':
			return { hidden: false, heading: 'MULTIPLAYER · No worlds yet', buttons: [] };
		case 'ready':
			return {
				hidden: false,
				heading: `MULTIPLAYER · ${state.playing} playing`,
				buttons: sortWorlds(state.worlds).map((world) => ({
					world,
					label: formatWorldButton(world, state.pingMs, own),
					full: world.playing >= world.seats && !keepsSeat(world, own)
				}))
			};
	}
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
			return { message: '' };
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

/** Fetches `GET /worlds` with a 2 s limit, never throwing. */
export async function fetchWorlds(
	wsUrl: string,
	options: FetchWorldsOptions = {}
): Promise<FetchWorldsResult> {
	const timeoutMs = options.timeoutMs ?? WORLDS_TIMEOUT_MS;
	const fetchImpl = options.fetchImpl ?? globalThis.fetch;
	const now = options.now ?? (() => 0);
	const controller = new AbortController();
	let timedOut = false;
	const timer = setTimeout(() => {
		timedOut = true;
		controller.abort();
	}, timeoutMs);
	const start = now();
	const query = !options.shared ? '' : options.waves ? '?shared=1&waves=1' : '?shared=1';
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
				: {})
		}));
		const playing =
			typeof raw['playing'] === 'number'
				? raw['playing']
				: worlds.reduce((sum, w) => sum + w.playing, 0);
		return { ok: true, data: { worlds, playing }, pingMs };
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
 * The row's state from one `GET /worlds` answer (#2258): any failure, refused or
 * timed out, is `offline` (hidden); `pingMs` is the socket ping once measured,
 * else the fetch's own round trip.
 */
export function rowStateFrom(res: FetchWorldsResult, pingMs: number | null): WorldsRowState {
	if (!res.ok) return { kind: 'offline' };
	if (res.data.worlds.length === 0) return { kind: 'empty' };
	return {
		kind: 'ready',
		playing: res.data.playing,
		worlds: res.data.worlds,
		pingMs: pingMs ?? res.pingMs
	};
}
