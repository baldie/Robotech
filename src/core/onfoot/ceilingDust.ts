/**
 * Ceiling dust (#806): the pilot on foot inside a building, and something
 * shakes it (a round on its walls, a pod's foot coming down outside, a hit on
 * the SDF-1's hull, the building rumbling before it goes): fine dust sifts
 * from the ceiling in a few soft trickles near them, drifts down and is gone.
 * Bigger shake, more trickles; a far one, a wisp; a quiet building, none.
 *
 * It rides the shakes the view already feels (#791's footShake, #743's ship
 * hits, #581's rumble), so the shake, the muffled battle (#719) and the dust
 * are one felt moment. Engine-free; render/city/ceilingDustView draws it.
 *
 * Its own small pool on the soft smoke system (#402): one draw call while
 * any dust is in the air, none after. Two triangles a puff, counted in the
 * effects' slice (core/city/fxBudget `ceilingDust`, #519). Underground, the
 * showers a foe's feet shake loose overhead (#2460, onfoot/overheadDust) fall
 * from the same pool.
 *
 * Taste call (colour-lighting, pacing): David kept it, standard since
 * 2026-12-12 (#986). Sizes, counts and times are still the first guesses.
 * `?ceilingdust=off` is the debug kill switch.
 */
import { ceilingAt, type Interior } from '../city/interior';
import type { CityLayout } from '../city/layout';
import { ceilingSpots, type SpotsAround } from '../city/wreck';
import type { Vec3 } from '../math';
import { HALL_SHOWER, OVERHEAD_DUST, ROOM_SHOWER, type Shower } from './overheadDust';
import {
	addEmitter,
	createSmokeSystem,
	spawn,
	stepSmoke,
	type Emitter,
	type SmokeSpec,
	type SmokeSystem
} from '../smoke/system';

/**
 * A trickle's puffs: small, pale, falling from the slab and spreading a
 * little as they settle. Born one after another at one spot, so they read
 * as a thin stream, not a cloud.
 */
export const DUST_SIFT: SmokeSpec = {
	life: [1.3, 2],
	size: [0.07, 0.32],
	sizeJitter: [0.8, 1.2],
	rise: -1.4,
	scatter: 0.12,
	drag: 1.4,
	spread: 0.12,
	wind: [0.04, 0.02],
	spin: 0.3,
	alpha: 0.6,
	fadeIn: 0.12,
	fadeOut: 0.45,
	tone: [0, 0.2],
	flame: false
};

export const CEILING_DUST = {
	/** Puffs the trickles hold in the air at once. */
	puffs: { desktop: 16, lowPower: 6 },
	/** The whole pool, two triangles a puff (#519): four of a walker's steps underground (#2460), or the trickles. */
	pool: { desktop: 40, lowPower: 16 },
	/** Puffs a trickle lays, one after another, `gap` seconds apart. */
	perTrickle: { desktop: 4, lowPower: 3 },
	gap: 0.14,
	/** A shake (the graze jolt's metres of aim) under this lets no dust go. */
	least: 0.15,
	/** At this shake or more, every trickle the pool holds. */
	full: 1.8,
	/** A hit on the hull outside (#743): a light sprinkle across the room. */
	shipHit: 0.5,
	/** The building the pilot is in rumbling (#581): this shake, every `rumbleEvery` seconds. */
	rumble: 3,
	rumbleEvery: 0.6,
	/**
	 * Where trickles start: just under the slab, ahead of the pilot and within
	 * the view's sides. Never right overhead: under a 3 m ceiling the eye sees
	 * the slab only from about 3 m off, so a trickle nearer falls out of sight.
	 */
	spots: { near: 2.6, far: 6.5, under: 0.08, wall: 0.4, arc: 0.55 }
} as const;

type Tier = 'desktop' | 'lowPower';
const tier = (lowPower: boolean): Tier => (lowPower ? 'lowPower' : 'desktop');

/** Every puff the pool can hold. */
export function ceilingDustCapacity(lowPower: boolean): number {
	return CEILING_DUST.pool[tier(lowPower)];
}

/** How many trickles a shake of `amp` lets go: none under `least`, all the pool holds from `full`. */
export function tricklesFor(amp: number, lowPower: boolean): number {
	if (!(amp >= CEILING_DUST.least)) return 0;
	const t = tier(lowPower);
	const most = Math.floor(CEILING_DUST.puffs[t] / CEILING_DUST.perTrickle[t]);
	return Math.max(1, Math.round(most * Math.min(1, amp / CEILING_DUST.full)));
}

/**
 * Where `n` trickles start for a pilot whose feet are at `feet`, looking
 * along `facing` (radians on the ground plane, x toward z): under the ceiling
 * of the storey they stand on, ahead of them. Empty outdoors or on a roof.
 *
 * Given the building's `inside`, each spot sits under the floor's own ceiling
 * (a double-height lobby's, a slanted roof's), and none hangs over an open
 * well, where there is no ceiling to sift from.
 */
export function dustSpots(
	layout: CityLayout,
	feet: Vec3,
	facing: number,
	n: number,
	rnd: () => number,
	inside: (id: number) => Interior | null = () => null
): Vec3[] {
	if (n <= 0) return [];
	const id = layout.buildings.findIndex((b) =>
		b.parts.some(
			(p) =>
				feet.x >= p.x0 &&
				feet.x <= p.x1 &&
				feet.z >= p.z0 &&
				feet.z <= p.z1 &&
				feet.y >= p.y0 - 0.5 &&
				feet.y < p.y1
		)
	);
	if (id < 0) return [];
	const at: SpotsAround = { ...CEILING_DUST.spots, spots: n, facing };
	const spots = ceilingSpots(layout, id, feet, rnd, at);
	const held = inside(id);
	const floor = held?.floors.find(
		(f) => feet.y >= f.y - 0.5 && feet.y < f.ceiling && onFloor(f, feet)
	);
	if (!held || !floor) return spots;
	const k = held.floors.indexOf(floor);
	const holes = [
		...(floor.ceilingHole ? [floor.ceilingHole] : []),
		...held.wells.filter((w) => w.lower === k).map((w) => w.hole)
	];
	return spots
		.filter((p) => !holes.some((h) => p.x >= h.x0 && p.x <= h.x1 && p.z >= h.z0 && p.z <= h.z1))
		.map((p) => ({ ...p, y: ceilingAt(floor, p.x, p.z) - CEILING_DUST.spots.under }));
}

/** Is (x, z) within the floor's outline? */
function onFloor(f: Interior['floors'][number], p: Vec3): boolean {
	let inside = false;
	const o = f.outline;
	for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
		const [xi, zi] = o[i]!;
		const [xj, zj] = o[j]!;
		if (zi > p.z !== zj > p.z && p.x < ((xj - xi) * (p.z - zi)) / (zj - zi) + xi) inside = !inside;
	}
	return inside;
}

/** On by default since #986; `?ceilingdust=off` is the debug kill switch. */
export function pickCeilingDust(search: string): boolean {
	const raw = new URLSearchParams(search).get('ceilingdust')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

export interface CeilingDust {
	readonly system: SmokeSystem;
	readonly capacity: number;
	/** A trickle from each of `spots`, from `now` (seconds). One whose trickle is still falling is skipped. */
	sift(spots: readonly Vec3[], now: number): void;
	/**
	 * A shower for each of `showers` (#2460), from `now`. A pool running low
	 * thins them, never dropping one while two puffs are free.
	 */
	shower(showers: readonly Shower[], now: number): void;
	/** A step of `dt` seconds ending at `now`. */
	step(now: number, dt: number): void;
	readonly busy: boolean;
	reset(): void;
}

export function createCeilingDust({
	lowPower,
	rnd
}: {
	lowPower: boolean;
	rnd: () => number;
}): CeilingDust {
	const t = tier(lowPower);
	const capacity = ceilingDustCapacity(lowPower);
	const per = CEILING_DUST.perTrickle[t];
	const system = createSmokeSystem(capacity, rnd);
	// One emitter a trickle, laid by hand (never steady): the pool's trickles at once.
	const trickles: Emitter[] = Array.from({ length: Math.floor(CEILING_DUST.puffs[t] / per) }, () =>
		addEmitter(system, DUST_SIFT, { at: { x: 0, y: 0, z: 0 }, cap: per, on: false })
	);
	// Every shower's source, moved to each in turn: a puff keeps the spot it was born at.
	const source = (spec: SmokeSpec) =>
		addEmitter(system, spec, { at: { x: 0, y: 0, z: 0 }, cap: capacity, on: false });
	const room = source(ROOM_SHOWER);
	const hall = source(HALL_SHOWER);
	return {
		system,
		capacity,
		sift(spots, now) {
			let k = 0;
			for (const at of spots) {
				while (k < trickles.length && trickles[k]!.live > 0) k++;
				const e = trickles[k++];
				if (!e) return;
				e.x = at.x;
				e.y = at.y;
				e.z = at.z;
				// A thin stream: the first at once, the rest a beat apart, a little uneven.
				const lag = rnd() * 0.12;
				for (let i = 0; i < per; i++)
					spawn(system, e, now + lag + i * CEILING_DUST.gap * (0.8 + 0.4 * rnd()));
			}
		},
		shower(showers, now) {
			for (const s of showers) {
				const e = s.hall ? hall : room;
				e.x = s.at.x;
				e.y = s.at.y;
				e.z = s.at.z;
				const n = Math.min(s.puffs, Math.ceil(system.freeCount / 2));
				for (let i = 0; i < n; i++) spawn(system, e, now + (i / n) * OVERHEAD_DUST.over);
			}
		},
		step(now, dt) {
			stepSmoke(system, now, dt);
		},
		get busy() {
			return system.liveCount > 0;
		},
		reset() {
			stepSmoke(system, Number.MAX_SAFE_INTEGER / 2, 0);
		}
	};
}
