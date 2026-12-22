/**
 * A building coming down (#454) on the soft smoke system (#402): the smoke
 * that pours from a badly hurt building's windows, the dust it sheds while it
 * rumbles, the big inked dust burst that covers its swap to rubble, and the
 * rubble burning, then only smoking. Engine-free; render/city/ruinView.ts
 * draws the pool.
 *
 * One pool, one draw call while anything smokes and none after. Each kind has
 * a fixed few slots: a building that needs one when all are taken takes the
 * oldest's, whose puffs already in the air finish where they were.
 *
 * Its puffs are two triangles each. The pool is counted (#519): what fits
 * its share of the effects' slice (core/city/fxBudget `buildingRuins`) is
 * drawn from there, and the rest is carved out of the broken glass's cap
 * (`ruinCede`, core/city/glass GlassOptions.cede), a pane being two
 * triangles too. The city's line is unchanged.
 *
 * Taste call (colour-lighting, pacing): sizes, rates and times are guesses,
 * not yet seen by David.
 */
import type { Vec3 } from '../math';
import { fxShare } from '../city/fxBudget';
import {
	addEmitter,
	createSmokeSystem,
	spawn,
	steadyRate,
	stepSmoke,
	type Emitter,
	type SmokeSpec,
	type SmokeSystem
} from './system';

/** Smoke pouring from the empty windows: grey, thick, leaning with the wind. */
export const WINDOW_SMOKE: SmokeSpec = {
	life: [3.5, 5.5],
	size: [1.6, 6.5],
	sizeJitter: [0.8, 1.2],
	rise: 2.4,
	scatter: 1.1,
	drag: 1,
	spread: 0.8,
	wind: [0.7, 0.3],
	spin: 0.35,
	alpha: 0.78,
	fadeIn: 0.08,
	fadeOut: 0.55,
	tone: [0.8, 0.45],
	flame: false
};

/** Dust shed down the walls while it rumbles: pale, falling. */
export const DUST_FALL: SmokeSpec = {
	life: [1.6, 2.6],
	size: [0.9, 3.4],
	sizeJitter: [0.8, 1.25],
	rise: -3,
	scatter: 1.2,
	drag: 0.8,
	spread: 1.5,
	wind: [0.2, 0.1],
	spin: 0.4,
	alpha: 0.72,
	fadeIn: 0.1,
	fadeOut: 0.5,
	tone: [0.05, 0.15],
	flame: false
};

/** The collapse: a big rolling burst of pale dust over the whole footprint. */
export const COLLAPSE_BURST: SmokeSpec = {
	life: [3, 4.6],
	size: [4, 12],
	sizeJitter: [0.8, 1.25],
	rise: 3.5,
	scatter: 9,
	drag: 0.9,
	spread: 2,
	wind: [0.3, 0.12],
	spin: 0.3,
	alpha: 0.96,
	fadeIn: 0.03,
	fadeOut: 0.6,
	tone: [0, 0.25],
	flame: false
};

/** The rubble's flames: a few licking up out of the pile. */
export const RUBBLE_FLAME: SmokeSpec = {
	life: [0.5, 0.9],
	size: [1.5, 0.5],
	sizeJitter: [0.75, 1.2],
	rise: 3.6,
	scatter: 0.7,
	drag: 0.35,
	spread: 1.4,
	wind: [0.3, 0.12],
	spin: 1.2,
	alpha: 0.6,
	fadeIn: 0.12,
	fadeOut: 0.45,
	tone: [0, 1],
	flame: true
};

/** The rubble's smoke: a dark column greying as it climbs. */
export const RUBBLE_SMOKE: SmokeSpec = {
	life: [5, 7.5],
	size: [1.4, 5.4],
	sizeJitter: [0.85, 1.2],
	rise: 3,
	scatter: 0.6,
	drag: 1.2,
	spread: 1.4,
	wind: [0.7, 0.3],
	spin: 0.3,
	alpha: 0.72,
	fadeIn: 0.06,
	fadeOut: 0.6,
	tone: [1, 0.4],
	flame: false
};

/**
 * Smoke under the ceiling of a badly hurt building (#531), round the pilot
 * inside it: slow, low, dark, pooling against the slab rather than rising
 * through it.
 */
export const CEILING_SMOKE: SmokeSpec = {
	life: [5, 8],
	size: [1.4, 2.6],
	sizeJitter: [0.8, 1.2],
	rise: 0.25,
	scatter: 0.5,
	drag: 1.2,
	spread: 2.5,
	wind: [0.15, 0.08],
	spin: 0.2,
	alpha: 0.55,
	fadeIn: 0.15,
	fadeOut: 0.6,
	tone: [0.75, 0.6],
	flame: false
};

type Tier = 'desktop' | 'lowPower';

export const RUIN_SMOKE = {
	/** Buildings smoking from their windows at once, and each one's live puffs. */
	window: { slots: { desktop: 4, lowPower: 2 }, cap: { desktop: 28, lowPower: 12 } },
	/** Under the ceiling round the pilot inside a badly hurt building (#531): one floor at a time. */
	ceiling: { slots: { desktop: 1, lowPower: 1 }, cap: { desktop: 24, lowPower: 8 } },
	/** Buildings rumbling at once. */
	dust: { slots: { desktop: 2, lowPower: 1 }, cap: { desktop: 60, lowPower: 24 } },
	/**
	 * Collapses in the air at once, and the puffs of each: doubled by #581
	 * (David: "double the amount of smoke"), from 100 and 40.
	 */
	burst: { slots: { desktop: 2, lowPower: 1 }, cap: { desktop: 200, lowPower: 80 } },
	/** Piles burning at once: each its flames and its smoke. */
	fire: {
		slots: { desktop: 3, lowPower: 1 },
		flame: { desktop: 10, lowPower: 5 },
		smoke: { desktop: 26, lowPower: 12 }
	}
} as const;

/** Every puff the pool can hold: what it takes from the glass's cap. */
export function ruinSmokeCapacity(lowPower: boolean): number {
	const t: Tier = lowPower ? 'lowPower' : 'desktop';
	const r = RUIN_SMOKE;
	return (
		r.window.slots[t] * r.window.cap[t] +
		r.ceiling.slots[t] * r.ceiling.cap[t] +
		r.dust.slots[t] * r.dust.cap[t] +
		r.burst.slots[t] * r.burst.cap[t] +
		r.fire.slots[t] * (r.fire.flame[t] + r.fire.smoke[t])
	);
}

/**
 * Puffs of the pool the effects' slice cannot hold: the broken glass gives
 * up this many panes for them (#454, #519).
 */
export function ruinCede(lowPower: boolean): number {
	return Math.max(0, ruinSmokeCapacity(lowPower) - fxShare('buildingRuins', lowPower) / 2);
}

interface Slot {
	readonly emitters: readonly Emitter[];
	building: number;
	since: number;
	spots: readonly Vec3[];
}

export interface RuinSmoke {
	readonly system: SmokeSystem;
	readonly capacity: number;
	/** Badly hurt: smoke from its windows, at `spots`, from `now` (seconds). */
	wound(building: number, spots: readonly Vec3[], now: number): void;
	/**
	 * The pilot is inside badly hurt `building` (#531): smoke under the
	 * ceiling at `spots` round them, from `now`. No spots: none.
	 */
	haze(building: number, spots: readonly Vec3[], now: number): void;
	/** Rumbling: dust down its walls, at `spots`. */
	rumble(building: number, spots: readonly Vec3[], now: number): void;
	/**
	 * Down: its window smoke and dust stop, the burst goes up over `burst`,
	 * and its pile burns at `fires`. With `overS` (#581, the building sinking
	 * that long), half the burst goes up at once and the rest rolls out over
	 * it, the most at its end, when the rubble is swapped in under it.
	 */
	fall(
		building: number,
		burst: readonly Vec3[],
		fires: readonly Vec3[],
		now: number,
		overS?: number
	): void;
	/** Its pile burns at `fires` from `now` (#581: once it has sunk). */
	burn(building: number, fires: readonly Vec3[], now: number): void;
	/**
	 * A step of `dt` seconds ending at `now`. `pile` says how a fallen
	 * building's rubble is: burning, smoking or quiet.
	 */
	step(
		now: number,
		dt: number,
		pile: (building: number) => 'burning' | 'smoking' | 'quiet' | null
	): void;
	readonly busy: boolean;
	reset(): void;
}

export function createRuinSmoke({
	lowPower,
	rnd
}: {
	lowPower: boolean;
	rnd: () => number;
}): RuinSmoke {
	const t: Tier = lowPower ? 'lowPower' : 'desktop';
	const r = RUIN_SMOKE;
	const capacity = ruinSmokeCapacity(lowPower);
	const system = createSmokeSystem(capacity, rnd);
	const origin = { x: 0, y: 0, z: 0 };
	const avg = (s: SmokeSpec) => (s.life[0] + s.life[1]) / 2;
	const slots = (n: number, make: () => Emitter[]): Slot[] =>
		Array.from({ length: n }, () => ({
			emitters: make(),
			building: -1,
			since: -Infinity,
			spots: []
		}));
	const steady = (spec: SmokeSpec, cap: number, share: number) =>
		addEmitter(system, spec, {
			at: origin,
			cap,
			rate: steadyRate(cap, avg(spec), share),
			on: false
		});
	const windows = slots(r.window.slots[t], () => [steady(WINDOW_SMOKE, r.window.cap[t], 0.9)]);
	const ceilings = slots(r.ceiling.slots[t], () => [steady(CEILING_SMOKE, r.ceiling.cap[t], 0.9)]);
	const dust = slots(r.dust.slots[t], () => [steady(DUST_FALL, r.dust.cap[t], 0.95)]);
	const bursts = slots(r.burst.slots[t], () => [
		addEmitter(system, COLLAPSE_BURST, { at: origin, cap: r.burst.cap[t], on: false })
	]);
	const fires = slots(r.fire.slots[t], () => [
		steady(RUBBLE_FLAME, r.fire.flame[t], 0.85),
		steady(RUBBLE_SMOKE, r.fire.smoke[t], 0.9)
	]);
	/** A burst still rolling out (#581): its slot, from when, over how long, and how many are out. */
	const rolls: { slot: Slot; since: number; over: number; total: number; out: number }[] = [];
	const puff = (e: Emitter, spots: readonly Vec3[], i: number, born: number) => {
		const p = spots[i % spots.length]!;
		e.x = p.x;
		e.y = p.y;
		e.z = p.z;
		spawn(system, e, born);
	};
	const roll = (now: number) => {
		for (let k = rolls.length - 1; k >= 0; k--) {
			const r = rolls[k]!;
			const e = r.slot.emitters[0]!;
			// Taken by a newer collapse: what is in the air finishes where it was.
			if (r.slot.since !== r.since) {
				rolls.splice(k, 1);
				continue;
			}
			const u = Math.min(1, Math.max(0, (now - r.since) / r.over));
			const due = Math.round(r.total * u * u);
			while (r.out < due) puff(e, r.slot.spots, r.out++, now);
			if (r.out >= r.total) rolls.splice(k, 1);
		}
	};

	/** The slot this building has, or the oldest. */
	const take = (list: Slot[], building: number, spots: readonly Vec3[], now: number): Slot => {
		let slot = list.find((s) => s.building === building);
		if (!slot) {
			slot = list[0]!;
			for (const s of list) if (s.since < slot.since) slot = s;
		}
		slot.building = building;
		slot.since = now;
		slot.spots = spots;
		for (const e of slot.emitters) {
			e.on = spots.length > 0;
			e.carry = 0;
		}
		return slot;
	};
	const release = (list: Slot[], building: number) => {
		for (const s of list)
			if (s.building === building) {
				s.building = -1;
				for (const e of s.emitters) e.on = false;
			}
	};
	/** Each emitter of an active slot moved to one of its spots for this step's puffs. */
	const hop = (list: Slot[]) => {
		for (const s of list) {
			if (s.building < 0 || !s.spots.length) continue;
			s.emitters.forEach((e, k) => {
				const p = s.spots[Math.floor(rnd() * s.spots.length)]!;
				const q = k === 0 ? p : s.spots[Math.floor(rnd() * s.spots.length)]!;
				e.x = q.x;
				e.y = q.y;
				e.z = q.z;
			});
		}
	};

	return {
		system,
		capacity,
		wound(building, spots, now) {
			take(windows, building, spots, now);
		},
		haze(building, spots, now) {
			if (!spots.length) {
				release(ceilings, building);
				return;
			}
			const slot = ceilings.find((c) => c.building === building);
			// The same floor round the same pilot: move the spots, keep the clock.
			if (slot) slot.spots = spots;
			else take(ceilings, building, spots, now);
		},
		rumble(building, spots, now) {
			take(dust, building, spots, now);
		},
		fall(building, burst, at, now, overS = 0) {
			release(windows, building);
			release(ceilings, building);
			release(dust, building);
			if (burst.length) {
				const slot = take(bursts, building, [], now);
				const e = slot.emitters[0]!;
				slot.spots = burst;
				const first = overS > 0 ? Math.ceil(e.cap / 2) : e.cap;
				// Rolling out over a quarter second, the first of it at once.
				for (let i = 0; i < first; i++) puff(e, burst, i, now + 0.25 * rnd() * (i / first));
				if (first < e.cap)
					rolls.push({ slot, since: now, over: overS, total: e.cap - first, out: 0 });
			}
			if (at.length) take(fires, building, at, now);
		},
		burn(building, at, now) {
			if (at.length) take(fires, building, at, now);
		},
		step(now, dt, pile) {
			for (const s of fires) {
				if (s.building < 0) continue;
				const phase = pile(s.building);
				s.emitters[0]!.on = phase === 'burning';
				s.emitters[1]!.on = phase === 'burning' || phase === 'smoking';
				if (!phase || phase === 'quiet') s.building = -1;
			}
			hop(windows);
			hop(ceilings);
			hop(dust);
			hop(fires);
			roll(now);
			stepSmoke(system, now, dt);
		},
		get busy() {
			return (
				system.liveCount > 0 ||
				rolls.length > 0 ||
				[...windows, ...ceilings, ...dust, ...fires].some((s) => s.emitters.some((e) => e.on))
			);
		},
		reset() {
			for (const s of [...windows, ...ceilings, ...dust, ...bursts, ...fires]) {
				s.building = -1;
				s.since = -Infinity;
				s.spots = [];
				for (const e of s.emitters) e.on = false;
			}
			rolls.length = 0;
			stepSmoke(system, Number.MAX_SAFE_INTEGER / 2, 0);
		}
	};
}
