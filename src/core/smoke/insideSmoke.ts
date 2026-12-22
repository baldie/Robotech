/**
 * A hurt building's inside (#1709, after #1632): from its heavy stage, heavy
 * smoke and dust hang under the ceiling of every floor, all the time; in its
 * last leg, fire burns on every floor too, in rooms seeded per building and
 * floor (`burningRooms`), so the same rooms burn every run. Engine-free;
 * render/city/ruinInsideView.ts draws the pool round the pilot, reading the
 * building's `Ruins.damageStage` and core/city/ruin's `fall` events.
 *
 * Only the floor the pilot stands on is laid (every floor has it, and the
 * slabs hide the rest), round them, so one small pool covers the building.
 * One building at a time: the one the pilot is in. One draw call while
 * anything smokes, none after.
 *
 * Counted (#519): core/city/fxBudget `insideSmoke`, paid by flakes of the
 * broken glass's glitter (on the pavement, out of sight from inside).
 *
 * Taste call (colour-lighting, pacing): sizes, rates and counts are guesses,
 * not yet seen by David.
 */
import type { Vec3 } from '../math';
import type { CityLayout } from '../city/layout';
import { seeded } from '../breach/random';
import { ruinSeed } from '../city/ruin';
import { GROUND, LIFT, STOREY } from '../city/interior';
import type { SpotsAround } from '../city/wreck';
import {
	addEmitter,
	createSmokeSystem,
	spawn,
	steadyRate,
	stepSmoke,
	sweep,
	type Emitter,
	type SmokeSpec,
	type SmokeSystem
} from './system';
import { CEILING_SMOKE, RUBBLE_FLAME, RUBBLE_SMOKE } from './ruinSmoke';

/** Thick, dark smoke rolling slowly under a ceiling. */
export const INSIDE_CEILING_SMOKE: SmokeSpec = {
	...CEILING_SMOKE,
	life: [6, 9],
	size: [0.55, 0.95],
	rise: 0.1,
	scatter: 0.25,
	spread: 1,
	wind: [0.12, 0.06],
	alpha: 0.62,
	tone: [0.85, 0.7]
};

/** Pale dust drifting just under the ceiling, sinking a little. */
export const INSIDE_DUST: SmokeSpec = {
	...CEILING_SMOKE,
	life: [4, 6.5],
	size: [0.35, 0.75],
	rise: -0.1,
	scatter: 0.35,
	spread: 1.6,
	wind: [0.1, 0.05],
	spin: 0.3,
	alpha: 0.42,
	tone: [0.05, 0.2]
};

/** The last leg: flames on a floor, knee to waist high. */
export const FLOOR_FLAME: SmokeSpec = {
	...RUBBLE_FLAME,
	life: [0.45, 0.8],
	size: [0.85, 0.3],
	rise: 1.7,
	scatter: 0.35,
	spread: 0.55,
	wind: [0.06, 0.03],
	alpha: 0.72
};

/** Their smoke: a dark lick climbing to the ceiling. */
export const FLOOR_FIRE_SMOKE: SmokeSpec = {
	...RUBBLE_SMOKE,
	life: [1.8, 2.8],
	size: [0.3, 0.85],
	rise: 1.4,
	scatter: 0.3,
	drag: 1.6,
	spread: 0.45,
	wind: [0.08, 0.04]
};

type Tier = 'desktop' | 'lowPower';

export const INSIDE_SMOKE = {
	/** Live puffs of each kind at most. `thick` is the last leg's second layer of ceiling smoke. */
	smoke: { desktop: 24, lowPower: 8 },
	thick: { desktop: 8, lowPower: 2 },
	dust: { desktop: 10, lowPower: 4 },
	flame: { desktop: 16, lowPower: 6 },
	fireSmoke: { desktop: 6, lowPower: 4 },
	/**
	 * Where the ceiling smoke is laid round the pilot (core/city/wreck
	 * ceilingSpots): a few all round, and more ahead, within `arc` of where
	 * the eye looks, so a layer fills the view.
	 */
	around: { spots: 6, near: 3.5, far: 10, under: 1.15, wall: 1 } satisfies SpotsAround,
	ahead: { spots: 10, near: 3.5, far: 12, under: 1.15, wall: 1, arc: 1.1 } satisfies SpotsAround,
	/** And the dust, closer under the slab, ahead. */
	dustAround: {
		spots: 6,
		near: 2.5,
		far: 8,
		under: 0.85,
		wall: 0.7,
		arc: 1.1
	} satisfies SpotsAround,
	/** Laid again once the eye has turned this far (radians) from where it was laid. */
	turn: 0.7,
	/**
	 * Seeded burning rooms on each floor of each part, one to every `area` m²
	 * of it (`least` to `most`); the nearest `shown`, within `reach` m, drawn.
	 */
	fires: { area: 50, least: 2, most: 48, shown: 3, reach: 14, wall: 1, clear: 2.5 },
	/** Laid again once the pilot is this far (m) from where it was laid. */
	relay: 1.5
} as const;

/** Every puff the pool can hold. */
export function insideSmokeCapacity(lowPower: boolean): number {
	const t: Tier = lowPower ? 'lowPower' : 'desktop';
	const r = INSIDE_SMOKE;
	return r.smoke[t] + r.thick[t] + r.dust[t] + r.flame[t] + r.fireSmoke[t];
}

/** The storey a pilot's feet stand on, and its floor's top: as core/city/wreck ceilingSpots counts. */
export function floorAt(y: number): { k: number; y: number } {
	const k = Math.max(0, Math.round((y - LIFT) / STOREY));
	return { k, y: k === 0 ? GROUND : k * STOREY + LIFT };
}

/**
 * The rooms burning in building `id`'s last leg, on the floor whose feet are
 * at `feet` and in the part they stand in (#1709): spots on its floor, one to
 * every `INSIDE_SMOKE.fires.area` m² of it, seeded by its city, id, part and storey alone, so the
 * same rooms burn every run. Empty outside its parts.
 */
export function burningRooms(layout: CityLayout, id: number, feet: Vec3): Vec3[] {
	const parts = layout.buildings[id]?.parts ?? [];
	const i = parts.findIndex(
		(p) =>
			feet.x >= p.x0 &&
			feet.x <= p.x1 &&
			feet.z >= p.z0 &&
			feet.z <= p.z1 &&
			feet.y >= p.y0 - 0.5 &&
			feet.y < p.y1
	);
	if (i < 0) return [];
	const p = parts[i]!;
	const { k, y } = floorAt(feet.y);
	const rnd = seeded(ruinSeed(layout.seed, id) + 1709 + i * 997 + k * 131);
	const { area, least, most, wall } = INSIDE_SMOKE.fires;
	const rooms = Math.min(most, Math.max(least, Math.round(((p.x1 - p.x0) * (p.z1 - p.z0)) / area)));
	const along = (a: number, b: number) =>
		a + wall > b - wall ? (a + b) / 2 : a + wall + (b - a - 2 * wall) * rnd();
	const out: Vec3[] = [];
	for (let n = 0; n < rooms; n++) out.push({ x: along(p.x0, p.x1), y, z: along(p.z0, p.z1) });
	return out;
}

/** Of a floor's burning rooms, the ones drawn round `feet`: the nearest few in reach, none underfoot. */
export function firesNear(rooms: readonly Vec3[], feet: Vec3): Vec3[] {
	const { shown, reach, clear } = INSIDE_SMOKE.fires;
	return rooms
		.map((p) => ({ p, d: Math.hypot(p.x - feet.x, p.z - feet.z) }))
		.filter(({ d }) => d >= clear && d <= reach)
		.sort((a, b) => a.d - b.d)
		.slice(0, shown)
		.map(({ p }) => p);
}

/** What the pool lays round the pilot: ceiling smoke and dust spots, and fires (the last leg's). */
export interface InsideSpots {
	readonly smoke: readonly Vec3[];
	readonly dust: readonly Vec3[];
	readonly fires: readonly Vec3[];
}

export type InsideStage = 'heavy' | 'lastLeg';

export interface InsideSmoke {
	readonly system: SmokeSystem;
	readonly capacity: number;
	/**
	 * Building `building`'s inside smokes so round the pilot from `now`; a null
	 * stage stops it. With `full` (the pilot just walked in), a kind just lit
	 * starts full, as if it had been burning a whole life: never an empty
	 * ceiling filling up round them. Without, it builds up (the stage came on
	 * while they were inside).
	 */
	set(
		building: number,
		stage: InsideStage | null,
		spots: InsideSpots,
		now: number,
		full?: boolean
	): void;
	/** The building smoking inside, or -1. */
	readonly building: number;
	step(now: number, dt: number): void;
	readonly busy: boolean;
	reset(): void;
}

export function createInsideSmoke({
	lowPower,
	rnd
}: {
	lowPower: boolean;
	rnd: () => number;
}): InsideSmoke {
	const t: Tier = lowPower ? 'lowPower' : 'desktop';
	const r = INSIDE_SMOKE;
	const capacity = insideSmokeCapacity(lowPower);
	const system = createSmokeSystem(capacity, rnd);
	const origin = { x: 0, y: 0, z: 0 };
	const avg = (s: SmokeSpec) => (s.life[0] + s.life[1]) / 2;
	const steady = (spec: SmokeSpec, cap: number, share: number) =>
		addEmitter(system, spec, {
			at: origin,
			cap,
			rate: steadyRate(cap, avg(spec), share),
			on: false
		});
	const smoke = steady(INSIDE_CEILING_SMOKE, r.smoke[t], 0.9);
	const thick = steady(INSIDE_CEILING_SMOKE, r.thick[t], 0.9);
	const dust = steady(INSIDE_DUST, r.dust[t], 0.85);
	const flame = steady(FLOOR_FLAME, r.flame[t], 0.85);
	const fireSmoke = steady(FLOOR_FIRE_SMOKE, r.fireSmoke[t], 0.9);
	const all: readonly Emitter[] = [smoke, thick, dust, flame, fireSmoke];
	/** Each emitter's spots: it hops between them, a puff's worth each step. */
	const spotsOf = new Map<Emitter, readonly Vec3[]>();
	let building = -1;
	/** As system.ts prewarm, each puff born at one of `at`. */
	const fill = (e: Emitter, at: readonly Vec3[], now: number) => {
		for (let s = e.spec.life[1] - 1 / e.rate; s > 0; s -= 1 / e.rate) {
			const p = at[Math.floor(rnd() * at.length)]!;
			e.x = p.x;
			e.y = p.y;
			e.z = p.z;
			if (spawn(system, e, now - s) < 0) break;
		}
		sweep(system, now);
	};
	const stop = () => {
		building = -1;
		spotsOf.clear();
		for (const e of all) e.on = false;
	};
	return {
		system,
		capacity,
		set(id, stage, spots, now, full = false) {
			if (!stage) {
				if (id === building || id < 0) stop();
				return;
			}
			building = id;
			const last = stage === 'lastLeg';
			const lay = (e: Emitter, at: readonly Vec3[], on: boolean) => {
				const was = e.on;
				e.on = on && at.length > 0;
				if (e.on) spotsOf.set(e, at);
				else spotsOf.delete(e);
				if (full && e.on && !was && e.live === 0) fill(e, at, now);
			};
			lay(smoke, spots.smoke, true);
			lay(thick, spots.smoke, last);
			lay(dust, spots.dust, true);
			lay(flame, spots.fires, last);
			lay(fireSmoke, spots.fires, last);
		},
		get building() {
			return building;
		},
		step(now, dt) {
			for (const [e, at] of spotsOf) {
				const p = at[Math.floor(rnd() * at.length)]!;
				e.x = p.x;
				e.y = p.y;
				e.z = p.z;
			}
			stepSmoke(system, now, dt);
		},
		get busy() {
			return system.liveCount > 0 || all.some((e) => e.on);
		},
		reset() {
			stop();
		}
	};
}
