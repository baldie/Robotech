/**
 * The protoculture radar (#415). David, 2026-12-09: "small radar UI when on
 * foot with pings for protoculture. If it is above the player the blip should
 * be an upwards chevron. No radar when inside veritech, but the same subtle
 * blip sfx will be used when near a building hiding the protoculture pickup."
 *
 * On foot: a heading-up scope. Every `period` a ping goes out; a pickup in
 * range lights when the ping reaches it, and sounds the blip, so two pickups
 * near are two blips, the nearer first. A pickup more than a storey's step over or under the
 * pilot's feet is a chevron, up or down. Buildings further than the scope's
 * range but within `rim` show as a dim pip on its edge, so there is always a
 * way to go.
 *
 * In the Veritech: no scope, only the blip, repeating while a building that
 * still hides one is within `craftRange`, faster as it nears.
 *
 * Placing a building's pickups exactly takes hundreds of milliseconds
 * (city/protoculture pickupsFor), so the radar never asks for it: it uses the
 * building's own once on foot has placed them (the building at hand), and
 * until then a guess from the roll alone (city/protoculture pickupGuess, a few
 * ms, handed in as `guess`), one new building a frame, nearest first: the
 * floors are right, the spot is the lot's middle. Engine-free, and free of the
 * city's code, so the HUD can import it without pulling the city into the boot.
 */
import type { CityLayout } from '../city/layout';
import type { LootKind, LootPoint } from './loot';
import type { Protoculture } from './protoculture';

/*
 * Taste call (taste:ui and taste:audio, #415 card): the scope's reach and its
 * rhythm. David chose the pulse look on the card (#434, A). 60 m is the street and the buildings either side of it, deep lots
 * included (a 58 m lot's far pickups were off a 40 m scope from the kerb); a
 * ping every 2 s is calm (the HUD blinks no faster than once a second, theme.css).
 */
export const RADAR = {
	/** The scope's radius on foot (m, on plan). */
	range: 60,
	/** Buildings out to here show as pips on the scope's edge (m, on plan). */
	rim: 120,
	/** Milliseconds from one ping to the next. */
	period: 2000,
	/** Milliseconds the pulse ring takes to reach the edge. */
	travel: 1200,
	/** More than this over or under the pilot's feet is a chevron (m): a storey is 3.2. */
	storey: 1.5,
	/** In the Veritech: a building nearer than this blips (m). */
	craftRange: 60,
	/** The blip's interval there, at `craftRange` and at the building (ms). */
	craftSlow: 2400,
	craftFast: 450,
	/** Buildings guessed a frame: each is an interior build, about 3 ms. */
	budget: 1
} as const;

export interface Contact {
	/** A pickup's id, or `<building>.guess` while its spot is only guessed. */
	readonly id: string;
	/** Heading-up, in scope radii: to the right and ahead. A rim pip has length 1. */
	readonly right: number;
	readonly ahead: number;
	/** 1 a storey or more over the pilot (an up chevron), -1 under, else 0. */
	readonly level: -1 | 0 | 1;
	/** Beyond the scope's range: a pip on its edge, never pinged. */
	readonly rim: boolean;
	/** 1 the moment a ping reaches it, fading to 0 over a period. */
	readonly lit: number;
	/** What it is (#556): its colour and shape on the scope. */
	readonly kind: LootKind;
}

export interface RadarFrame {
	readonly contacts: readonly Contact[];
	/** Where the ping is: 0 to 1 through the period. */
	readonly phase: number;
	/** A ping reached a pickup this frame: play the blip. */
	readonly blip: boolean;
}

/** A point to find: a placed pickup, or a guess at the lot's middle. */
export interface Target {
	readonly id: string;
	readonly building: number;
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly guess: boolean;
	/** What it is (#556): protoculture unless said. */
	readonly kind?: LootKind;
}

export interface Radar {
	/** On foot: the pilot's feet at `at`, looking along `yaw` (forward is sin, cos). */
	foot(at: { x: number; y: number; z: number }, yaw: number, dtMs: number): RadarFrame;
	/** In the Veritech at `at`: true when the blip should play this frame. */
	craft(at: { x: number; y: number; z: number }, dtMs: number): boolean;
	/** Back in the machine, out of it, or a restart: the ping and the cadence start over. */
	rest(): void;
	/** How many buildings have been guessed: for a test. */
	readonly guessed: number;
}

export interface RadarWorld {
	readonly layout: CityLayout;
	/** The buildings whose lot, grown by `margin`, holds (x, z). */
	at(x: number, z: number, margin: number): readonly number[];
}

/** Metres on plan from (x, z) to a lot: 0 on it. */
function toLot(l: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) {
	return Math.hypot(Math.max(l.x0 - x, 0, x - l.x1), Math.max(l.z0 - z, 0, z - l.z1));
}

/** The kinds whose ping sounds the blip (#415): what is hidden. The rest only light (#556). */
const sounds = (kind: LootKind) => kind === 'protoculture' || kind === 'cassette';

/** The point in the ping's period at which the ring reaches a contact, 0 to 1: nearer first. */
export function pingAt(right: number, ahead: number): number {
	return (Math.min(1, Math.hypot(right, ahead)) * RADAR.travel) / RADAR.period;
}

/** The blip's interval in the Veritech, `metres` from the nearest hiding building. */
export function craftInterval(metres: number): number {
	const f = Math.min(1, Math.max(0, metres / RADAR.craftRange));
	return RADAR.craftFast + (RADAR.craftSlow - RADAR.craftFast) * f;
}

export function createRadar(
	protoculture: Pick<Protoculture, 'known' | 'collected'>,
	world: RadarWorld,
	/** A building's floors that hide one, by the roll alone, and their heights. */
	guessFloors: (id: number) => readonly { readonly floor: number; readonly y: number }[],
	/**
	 * More to find, placed (#450): Minmei's cassette on its shelf, and the
	 * stereo while it is carried. None if absent.
	 */
	extra: () => readonly Target[] = () => [],
	/**
	 * The rest of the pickups (#556): the run's supplies and the depots'
	 * toolkits. On the scope in their own colours, lit by the ping but never
	 * blipping (the blip is protoculture's and the tape's), and never heard
	 * from the Veritech.
	 */
	loot: () => readonly LootPoint[] = () => []
): Radar {
	const guesses = new Map<number, Target[]>();
	/** Milliseconds since each contact was last pinged. */
	const since = new Map<string, number>();
	let clock = 0;
	let cadence: number | null = null;

	function guess(id: number): Target[] {
		const l = world.layout.buildings[id]!.lot;
		const x = (l.x0 + l.x1) / 2,
			z = (l.z0 + l.z1) / 2;
		return guessFloors(id).map((f) => ({
			id: `${id}.${f.floor}`,
			building: id,
			x,
			y: f.y,
			z,
			guess: true
		}));
	}

	/** What is still to find in the buildings within `reach` of (x, z), guessing one more if it may. */
	function targets(x: number, z: number, reach: number): Target[] {
		const ids = world.at(x, z, reach);
		let next = -1,
			nextD = Infinity;
		const out: Target[] = [];
		for (const id of ids) {
			const placed = protoculture.known(id);
			if (placed) {
				for (const p of placed)
					if (!protoculture.collected.has(p.id))
						out.push({ id: p.id, building: id, x: p.x, y: p.y, z: p.z, guess: false });
				continue;
			}
			const g = guesses.get(id);
			if (g) {
				for (const t of g) if (!protoculture.collected.has(t.id)) out.push(t);
				continue;
			}
			const d = toLot(world.layout.buildings[id]!.lot, x, z);
			if (d < nextD) {
				nextD = d;
				next = id;
			}
		}
		for (const t of extra()) if (Math.hypot(t.x - x, t.z - z) <= reach + 60) out.push(t);
		for (let n = 0; n < RADAR.budget && next >= 0; n++) {
			const g = guess(next);
			guesses.set(next, g);
			for (const t of g) if (!protoculture.collected.has(t.id)) out.push(t);
			next = -1;
		}
		return out;
	}

	return {
		get guessed() {
			return guesses.size;
		},
		rest() {
			clock = 0;
			cadence = null;
			since.clear();
		},
		foot(at, yaw, dtMs) {
			cadence = null;
			const before = clock;
			clock += Math.max(0, dtMs);
			const wraps = Math.floor(clock / RADAR.period) > Math.floor(before / RADAR.period);
			const from = (before % RADAR.period) / RADAR.period;
			const to = (clock % RADAR.period) / RADAR.period;
			/** The ping passed `p` (0-1 of the period) this frame. */
			const passed = (p: number) =>
				dtMs >= RADAR.period ||
				(before === 0 && p === 0) ||
				(wraps ? p > from || p <= to : p > from && p <= to);
			const fwdX = Math.sin(yaw),
				fwdZ = Math.cos(yaw);
			const ts = targets(at.x, at.z, RADAR.rim);
			for (const p of loot())
				if (Math.hypot(p.x - at.x, p.z - at.z) <= RADAR.rim)
					ts.push({ ...p, building: -1, guess: false });
			// One contact per guessed building: the floor nearest the pilot's.
			const best = new Map<number, Target>();
			const all: Target[] = [];
			for (const t of ts) {
				if (!t.guess) {
					all.push(t);
					continue;
				}
				const b = best.get(t.building);
				if (!b || Math.abs(t.y - at.y) < Math.abs(b.y - at.y)) best.set(t.building, t);
			}
			all.push(...best.values());
			const contacts: Contact[] = [];
			let blip = false;
			const seen = new Set<string>();
			for (const t of all) {
				const dx = t.x - at.x,
					dz = t.z - at.z;
				const d = Math.hypot(dx, dz);
				if (d > RADAR.rim) continue;
				let right = (dx * fwdZ - dz * fwdX) / RADAR.range;
				let ahead = (dx * fwdX + dz * fwdZ) / RADAR.range;
				const rim = d > RADAR.range;
				if (rim) {
					right /= d / RADAR.range;
					ahead /= d / RADAR.range;
				}
				const dy = t.y - at.y;
				const level = dy > RADAR.storey ? 1 : dy < -RADAR.storey ? -1 : 0;
				const id = t.guess ? `${t.building}.guess` : t.id;
				seen.add(id);
				let ms = (since.get(id) ?? Infinity) + Math.max(0, dtMs);
				const kind = t.kind ?? 'protoculture';
				if (!rim && passed(pingAt(right, ahead))) {
					ms = 0;
					if (sounds(kind)) blip = true;
				}
				since.set(id, ms);
				const lit = rim ? 0 : Math.max(0, 1 - ms / RADAR.period);
				contacts.push({ id, right, ahead, level, rim, lit, kind });
			}
			for (const id of [...since.keys()]) if (!seen.has(id)) since.delete(id);
			return { contacts, phase: to, blip };
		},
		craft(at, dtMs) {
			clock = 0;
			since.clear();
			let nearest = Infinity;
			for (const t of targets(at.x, at.z, RADAR.craftRange)) {
				const l = world.layout.buildings[t.building]!.lot;
				nearest = Math.min(nearest, Math.hypot(toLot(l, at.x, at.z), at.y - t.y));
			}
			if (nearest > RADAR.craftRange) {
				cadence = null;
				return false;
			}
			// Coming into range blips at once; then on the interval for the distance.
			if (cadence === null) {
				cadence = 0;
				return true;
			}
			cadence += Math.max(0, dtMs);
			if (cadence < craftInterval(nearest)) return false;
			cadence = 0;
			return true;
		}
	};
}
