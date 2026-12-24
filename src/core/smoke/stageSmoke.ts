/**
 * A building's four damage stages on the soft smoke system (#1632, #402):
 * light smoke from its top windows; heavy smoke from them; fire and smoke from
 * a few seeded windows; and the rubble's own heavy column, which smokes long
 * after the pile's fires (core/smoke/ruinSmoke) have died. Engine-free;
 * render/city/ruinStageView.ts draws the pool, reacting to core/city/ruin's
 * `stage`, `fall` and `settle` events.
 *
 * One pool, one draw call while anything smokes and none after. Each kind has
 * a fixed few slots: a building that needs one when all are taken takes the
 * oldest's, whose puffs already in the air finish where they were.
 *
 * Counted (#519): core/city/fxBudget `buildingStages`, paid by flakes of the
 * broken glass's glitter.
 *
 * Taste call (colour-lighting, pacing): sizes, rates and counts are guesses,
 * not yet seen by David.
 */
import type { Vec3 } from '../math';
import {
	addEmitter,
	createSmokeSystem,
	steadyRate,
	stepSmoke,
	type Emitter,
	type SmokeSpec,
	type SmokeSystem
} from './system';
import { WINDOW_SMOKE, RUBBLE_FLAME, RUBBLE_SMOKE } from './ruinSmoke';

/** The light stage: thin, pale wisps from the top floor's windows. */
export const LIGHT_SMOKE: SmokeSpec = {
	...WINDOW_SMOKE,
	life: [3, 4.5],
	size: [0.9, 3.4],
	rise: 2,
	alpha: 0.55,
	tone: [0.35, 0.2]
};

/** The medium stage on: thick, dark smoke rolling out of the top windows. */
export const HEAVY_SMOKE: SmokeSpec = {
	...WINDOW_SMOKE,
	life: [4, 6.5],
	size: [2, 8],
	rise: 2.8,
	alpha: 0.85,
	tone: [0.95, 0.55]
};

/** The heavy stage on: flames licking out of a window. */
export const WINDOW_FLAME: SmokeSpec = {
	...RUBBLE_FLAME,
	life: [0.6, 1],
	size: [2.4, 0.8],
	rise: 2.6,
	alpha: 0.75
};

/** Its fire's smoke: a dark plume over the flames. */
export const FIRE_SMOKE: SmokeSpec = {
	...RUBBLE_SMOKE,
	life: [3.5, 5.5],
	size: [1.2, 4.6]
};

type Tier = 'desktop' | 'lowPower';

export const STAGE_SMOKE = {
	/** Buildings in their light stage smoking at once, and each one's live puffs. */
	light: { slots: { desktop: 3, lowPower: 1 }, cap: { desktop: 6, lowPower: 4 } },
	/** Buildings (or piles, after) pouring heavy smoke at once. */
	heavy: { slots: { desktop: 3, lowPower: 1 }, cap: { desktop: 12, lowPower: 8 } },
	/** Buildings burning from their windows at once: each its flames and their smoke. */
	fire: {
		slots: { desktop: 2, lowPower: 1 },
		flame: { desktop: 14, lowPower: 6 },
		smoke: { desktop: 7, lowPower: 4 }
	},
	/** Windows burning in the heavy stage, and in the last leg (every floor). */
	windows: { heavy: 4, lastLeg: 10 },
	/** Top windows the smoke comes from. */
	top: 6
} as const;

/** Every puff the pool can hold. */
export function stageSmokeCapacity(lowPower: boolean): number {
	const t: Tier = lowPower ? 'lowPower' : 'desktop';
	const r = STAGE_SMOKE;
	return (
		r.light.slots[t] * r.light.cap[t] +
		r.heavy.slots[t] * r.heavy.cap[t] +
		r.fire.slots[t] * (r.fire.flame[t] + r.fire.smoke[t])
	);
}

interface Slot {
	readonly emitters: readonly Emitter[];
	building: number;
	since: number;
	spots: readonly Vec3[];
}

export type StageKind = 'light' | 'heavy' | 'fire';

export interface StageSmoke {
	readonly system: SmokeSystem;
	readonly capacity: number;
	/** Building `building` smokes (or burns) this way at `spots` from `now`; no spots stops it. */
	set(kind: StageKind, building: number, spots: readonly Vec3[], now: number): void;
	/** Every kind of building `building`'s stops. */
	stop(building: number): void;
	/** The building whose slot of `kind` holds `building`, for a check: true if it smokes so. */
	has(kind: StageKind, building: number): boolean;
	step(now: number, dt: number): void;
	readonly busy: boolean;
	reset(): void;
}

export function createStageSmoke({
	lowPower,
	rnd
}: {
	lowPower: boolean;
	rnd: () => number;
}): StageSmoke {
	const t: Tier = lowPower ? 'lowPower' : 'desktop';
	const r = STAGE_SMOKE;
	const capacity = stageSmokeCapacity(lowPower);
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
	const slots = (n: number, make: () => Emitter[]): Slot[] =>
		Array.from({ length: n }, () => ({
			emitters: make(),
			building: -1,
			since: -Infinity,
			spots: []
		}));
	const kinds: Record<StageKind, Slot[]> = {
		light: slots(r.light.slots[t], () => [steady(LIGHT_SMOKE, r.light.cap[t], 0.9)]),
		heavy: slots(r.heavy.slots[t], () => [steady(HEAVY_SMOKE, r.heavy.cap[t], 0.9)]),
		fire: slots(r.fire.slots[t], () => [
			steady(WINDOW_FLAME, r.fire.flame[t], 0.85),
			steady(FIRE_SMOKE, r.fire.smoke[t], 0.9)
		])
	};
	const all = () => [...kinds.light, ...kinds.heavy, ...kinds.fire];
	const release = (s: Slot) => {
		s.building = -1;
		s.spots = [];
		for (const e of s.emitters) e.on = false;
	};
	return {
		system,
		capacity,
		set(kind, building, spots, now) {
			const list = kinds[kind];
			let slot = list.find((s) => s.building === building);
			if (!spots.length) {
				if (slot) release(slot);
				return;
			}
			if (!slot) {
				slot = list[0]!;
				for (const s of list) if (s.since < slot.since) slot = s;
				slot.since = now;
			}
			slot.building = building;
			slot.spots = spots;
			for (const e of slot.emitters) e.on = true;
		},
		stop(building) {
			for (const s of all()) if (s.building === building) release(s);
		},
		has(kind, building) {
			return kinds[kind].some((s) => s.building === building);
		},
		step(now, dt) {
			// Each emitter of a busy slot hops to one of its spots for this step's puffs.
			for (const s of all()) {
				if (s.building < 0 || !s.spots.length) continue;
				for (const e of s.emitters) {
					const p = s.spots[Math.floor(rnd() * s.spots.length)]!;
					e.x = p.x;
					e.y = p.y;
					e.z = p.z;
				}
			}
			stepSmoke(system, now, dt);
		},
		get busy() {
			return system.liveCount > 0 || all().some((s) => s.emitters.some((e) => e.on));
		},
		reset() {
			for (const s of all()) {
				release(s);
				s.since = -Infinity;
			}
			// Every puff let go: a sweep far past any life. The new run's clock starts
			// at 0, so any left would fill their emitters' caps until it caught up (#2922).
			stepSmoke(system, Number.MAX_SAFE_INTEGER / 2, 0);
		}
	};
}
