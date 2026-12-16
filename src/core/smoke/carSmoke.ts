/**
 * A damaged car smokes from under its bonnet (#1497), on the soft smoke
 * system (#402): a thin pale wisp after its first hit, thick grey smoke by
 * its last, and a dead car keeps pouring dark smoke for good. Engine-free;
 * render/city/driveView.ts draws the pool in the cel puff look every smoke
 * shares (#1303).
 *
 * Render only reads: the level is the car's health in core (`run.drive`,
 * `run.cars`, drive/drive `hitCar` and the crash damage of `driveStep`), and
 * a street car a hit crushed reads as dead. Nothing here changes the run. The
 * pool steps on the run's clock and draws from a seeded() stream, so the same
 * run smokes the same.
 *
 * A few sources at once, the damaged cars nearest the eye: each a slot of
 * three emitters (wisp, thick, wreck), puffs laid by hand at the level's
 * rate, each born where the bonnet is that instant, so a moving car leaves a
 * trail and a still one sends a column straight up.
 *
 * Taste call (colour-lighting): sizes, rates and tones are a guess, not yet
 * seen by David.
 */
import {
	DRIVE,
	type CarClass,
	type DriveTuning,
	type MovedCar,
	type ParkedCar
} from '../drive/drive';
import type { Vec3 } from '../math';
import {
	addEmitter,
	createSmokeSystem,
	spawn,
	stepSmoke,
	type Emitter,
	type SmokeSpec,
	type SmokeSystem
} from './system';

/** One hit or two in: a thin pale wisp. */
export const WISP_SMOKE: SmokeSpec = {
	life: [0.8, 1.4],
	size: [0.12, 0.5],
	sizeJitter: [0.8, 1.15],
	rise: 0.9,
	scatter: 0.25,
	drag: 0.6,
	spread: 0.15,
	wind: [0.3, 0.12],
	spin: 0.6,
	alpha: 0.4,
	fadeIn: 0.1,
	fadeOut: 0.45,
	tone: [0.15, 0.05],
	flame: false
};

/** Badly hurt, at its last hit or near it: thick grey smoke. */
export const THICK_SMOKE: SmokeSpec = {
	life: [1.2, 1.8],
	size: [0.2, 0.85],
	sizeJitter: [0.85, 1.2],
	rise: 2,
	scatter: 0.35,
	drag: 0.8,
	spread: 0.25,
	wind: [0.3, 0.12],
	spin: 0.5,
	alpha: 0.7,
	fadeIn: 0.08,
	fadeOut: 0.5,
	tone: [0.7, 0.5],
	flame: false
};

/** A dead car: dark smoke, heavy and for good. */
export const WRECK_SMOKE: SmokeSpec = {
	life: [1.4, 2.2],
	size: [0.3, 1.15],
	sizeJitter: [0.85, 1.2],
	rise: 2.6,
	scatter: 0.4,
	drag: 0.9,
	spread: 0.35,
	wind: [0.3, 0.12],
	spin: 0.4,
	alpha: 0.85,
	fadeIn: 0.06,
	fadeOut: 0.55,
	tone: [1, 0.8],
	flame: false
};

export const CAR_SMOKE = {
	/** Live puffs at most, every source together: two triangles each. */
	puffs: { desktop: 48, lowPower: 24 },
	/** Damaged cars smoking at once, the nearest the eye. */
	sources: { desktop: 4, lowPower: 2 },
	/** The level a living car reaches on its last hit (health 1): a wreck's is 1. */
	lastHit: 0.85,
	/** Puffs a second: `base` at the least damage, `base + more` dead; the level eased in by `curve`. */
	rate: { base: 0.8, more: 5.2, curve: 1.5 },
	/** At or past this level the smoke is the thick kind. */
	thick: 0.5,
	/** The bonnet: its share of the half-length ahead of the middle, and of the height up. */
	ahead: 0.72,
	up: 0.5
} as const;

/**
 * How hard a car smokes, 0..1, from its health: 0 whole, rising with each
 * hit to `CAR_SMOKE.lastHit` at health 1, and 1 dead.
 */
export function smokeLevel(health: number, full: number, dead: boolean): number {
	if (dead) return 1;
	if (!(full > 0) || !(health < full)) return 0;
	const hurt = (full - Math.max(0, health)) / Math.max(1, full - 1);
	return Math.min(0.95, CAR_SMOKE.lastHit * hurt);
}

/** Puffs a second at `level`: none at 0. */
export function smokeRate(level: number): number {
	if (!(level > 0)) return 0;
	const r = CAR_SMOKE.rate;
	return r.base + r.more * Math.min(1, level) ** r.curve;
}

/** The smoke a level makes: a wisp, thick smoke, or a wreck's. */
export const smokeSpec = (level: number): SmokeSpec =>
	level >= 1 ? WRECK_SMOKE : level >= CAR_SMOKE.thick ? THICK_SMOKE : WISP_SMOKE;

/** Where a car's bonnet is: ahead of its middle, up toward its top. */
export function bonnet(car: {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly heading: number;
	readonly hd: number;
	readonly h: number;
}): Vec3 {
	// The nose is (sin, cos).
	const ahead = car.hd * CAR_SMOKE.ahead;
	return {
		x: car.x + Math.sin(car.heading) * ahead,
		y: car.y + car.h * CAR_SMOKE.up,
		z: car.z + Math.cos(car.heading) * ahead
	};
}

/** A damaged car, as the smoke reads it: its id, its bonnet, its class and how hard it smokes. */
export interface SmokeSource {
	readonly id: number;
	readonly at: Vec3;
	readonly cls: CarClass;
	readonly level: number;
}

/**
 * The damaged cars that smoke this frame, nearest `eye` first, at most `n`:
 * the driven car (drawn at `pose` when given), every moved car, and every
 * street car `wrecked` (a hit crushed it where it was parked). Whole cars never.
 */
export function carSmokeSources(
	drive: (MovedCar & { readonly cls: CarClass }) | null | undefined,
	pose: { readonly position: Vec3; readonly facing: number } | null,
	moved: readonly MovedCar[] | undefined,
	parked: readonly ParkedCar[],
	wrecked: (id: number) => boolean,
	eye: Vec3,
	n: number,
	t: DriveTuning = DRIVE
): SmokeSource[] {
	const out: (SmokeSource & { d: number })[] = [];
	const add = (car: ParkedCar, x: number, y: number, z: number, heading: number, level: number) => {
		if (!(level > 0)) return;
		const at = bonnet({ x, y, z, heading, hd: car.hd, h: car.h });
		const d = (at.x - eye.x) ** 2 + (at.y - eye.y) ** 2 + (at.z - eye.z) ** 2;
		out.push({ id: car.id, at, cls: car.cls, level, d });
	};
	const seen = new Set<number>();
	if (drive) {
		seen.add(drive.id);
		const car = parked[drive.id];
		if (car) {
			const p = pose?.position ?? drive;
			add(
				car,
				p.x,
				p.y,
				p.z,
				pose?.facing ?? drive.heading,
				smokeLevel(drive.health, t.classes[car.cls].health, drive.dead)
			);
		}
	}
	for (const m of moved ?? []) {
		if (seen.has(m.id)) continue;
		seen.add(m.id);
		const car = parked[m.id];
		if (car)
			add(car, m.x, m.y, m.z, m.heading, smokeLevel(m.health, t.classes[car.cls].health, m.dead));
	}
	for (const car of parked)
		if (!seen.has(car.id) && wrecked(car.id)) add(car, car.x, car.y, car.z, car.heading, 1);
	out.sort((a, b) => a.d - b.d || a.id - b.id);
	return out.slice(0, Math.max(0, n)).map(({ id, at, cls, level }) => ({ id, at, cls, level }));
}

export interface CarSmoke {
	readonly system: SmokeSystem;
	/** Puffs it can show at once: two triangles each. */
	readonly capacity: number;
	/** Cars it smokes at once. */
	readonly sources: number;
	/** A step of `dt` seconds ending at `now`: puffs from each source (past `sources`, ignored). */
	step(now: number, dt: number, sources: readonly SmokeSource[]): void;
	/** Whether anything is in the air. */
	readonly busy: boolean;
	/** A new run: every puff gone. */
	reset(): void;
}

interface Slot {
	id: number;
	carry: number;
	readonly wisp: Emitter;
	readonly thick: Emitter;
	readonly wreck: Emitter;
}

export function createCarSmoke({
	lowPower,
	rnd
}: {
	lowPower: boolean;
	rnd: () => number;
}): CarSmoke {
	const tier = lowPower ? 'lowPower' : 'desktop';
	const capacity = CAR_SMOKE.puffs[tier];
	const n = CAR_SMOKE.sources[tier];
	const system = createSmokeSystem(capacity, rnd);
	const cap = Math.floor(capacity / n);
	const at = { x: 0, y: 0, z: 0 };
	const slots: Slot[] = [];
	for (let i = 0; i < n; i++)
		slots.push({
			id: -1,
			carry: 0,
			wisp: addEmitter(system, WISP_SMOKE, { at, cap, on: false }),
			thick: addEmitter(system, THICK_SMOKE, { at, cap, on: false }),
			wreck: addEmitter(system, WRECK_SMOKE, { at, cap, on: false })
		});
	const pick = (s: Slot, level: number) =>
		level >= 1 ? s.wreck : level >= CAR_SMOKE.thick ? s.thick : s.wisp;
	return {
		system,
		capacity,
		sources: n,
		step(now, dt, sources) {
			// The emitters' rates are 0: stepSmoke only lets the dead go.
			stepSmoke(system, now, dt);
			const live = sources.length > n ? sources.slice(0, n) : sources;
			// A car that stopped smoking (or went out of the nearest few) frees its slot.
			for (const s of slots)
				if (s.id >= 0 && !live.some((c) => c.id === s.id)) {
					s.id = -1;
					s.carry = 0;
				}
			if (dt <= 0) return;
			for (const c of live) {
				const rate = smokeRate(c.level);
				if (rate <= 0) continue;
				let s = slots.find((x) => x.id === c.id);
				if (!s) {
					s = slots.find((x) => x.id < 0);
					if (!s) continue;
					s.id = c.id;
					s.carry = 0;
				}
				const e = pick(s, c.level);
				e.x = c.at.x;
				e.y = c.at.y;
				e.z = c.at.z;
				s.carry += rate * dt;
				while (s.carry >= 1) {
					s.carry -= 1;
					if (spawn(system, e, now - s.carry / rate) < 0) {
						s.carry = Math.min(s.carry, 1);
						break;
					}
				}
			}
		},
		get busy() {
			return system.liveCount > 0;
		},
		reset() {
			for (const s of slots) {
				s.id = -1;
				s.carry = 0;
			}
			// Every puff let go: a sweep far past any life.
			stepSmoke(system, Number.MAX_SAFE_INTEGER / 2, 0);
		}
	};
}
