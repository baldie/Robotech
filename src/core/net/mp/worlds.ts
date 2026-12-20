/**
 * Multiplayer phase 2, slice 1 (#2213): the `mpjoin` switch, the title's
 * world row data and quiet states, `GET /worlds` fetching (2 s limit),
 * `robotech.name` storage, and colour-fallback wording.
 */
import { SEAT_COLOURS } from './colour';
export { pickMpJoin } from '../mpJoin';

export const NAME_STORAGE_KEY = 'robotech.name';
export const WORLDS_TIMEOUT_MS = 2000;

export interface WorldInfo {
	readonly id: string;
	readonly biome: string;
	readonly wave: number;
	readonly playing: number;
	readonly seats: number;
	readonly taken: readonly string[];
}

export interface WorldsResponse {
	readonly worlds: readonly WorldInfo[];
	readonly playing: number;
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
	  };

export interface WorldButtonView {
	readonly world: WorldInfo;
	readonly label: string;
	readonly full: boolean;
}

export interface WorldsRowView {
	readonly heading: string;
	readonly buttons: readonly WorldButtonView[];
}

/** Formats one world button: biome, wave, players `n/8`, and ping, in that order. */
export function formatWorldButton(world: WorldInfo, pingMs: number | null): string {
	const base = `${world.biome} · wave ${world.wave} · ${world.playing}/${world.seats}`;
	return pingMs === null ? base : `${base} · ${Math.round(pingMs)} ms`;
}

/** Derives the title row's concise heading and buttons for every state (§6.1). */
export function worldsRowView(state: WorldsRowState): WorldsRowView {
	switch (state.kind) {
		case 'waking':
			return { heading: 'MULTIPLAYER · waking up…', buttons: [] };
		case 'offline':
			return { heading: 'Multiplayer offline', buttons: [] };
		case 'empty':
			return { heading: 'MULTIPLAYER · No worlds yet', buttons: [] };
		case 'ready':
			return {
				heading: `MULTIPLAYER · ${state.playing} playing`,
				buttons: state.worlds.map((world) => ({
					world,
					label: formatWorldButton(world, state.pingMs),
					full: world.playing >= world.seats
				}))
			};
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
	try {
		const res = await fetchImpl(`${mpHttpUrl(wsUrl)}/worlds`, {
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
			taken: Array.isArray(w.taken) ? w.taken.filter((c): c is string => typeof c === 'string') : []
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
