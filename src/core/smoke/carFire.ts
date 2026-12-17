/**
 * A car going up (#479) on the soft smoke system (#402): a fireball that
 * rolls up off the car and is gone in a second, a burst of black smoke that
 * climbs out of it, then the wreck burning out, a few flames and a sooty
 * column, for a while. Engine-free; render/city/carFireView.ts draws the pool.
 *
 * A fixed few fires at once, each a set of four emitters moved onto the car
 * that blows: a fifth blast takes the oldest fire's place, its puffs already
 * in the air finishing their lives where they were. One pool, so one draw
 * call while anything burns and none after.
 *
 * Taste call (colour-lighting): sizes, rates and times are a guess, not yet
 * seen by David.
 */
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

/** The flames of the blast itself: big, hot, quick, thrown up and out. */
export const FIREBALL: SmokeSpec = {
	life: [0.55, 1.1],
	size: [1.2, 3.4],
	sizeJitter: [0.8, 1.2],
	rise: 4.5,
	scatter: 4,
	drag: 0.3,
	spread: 1.3,
	wind: [0, 0],
	spin: 1.5,
	alpha: 0.95,
	fadeIn: 0.04,
	fadeOut: 0.35,
	tone: [0, 1],
	flame: true
};

/** The black smoke the blast throws up after it. */
export const BLAST_SMOKE: SmokeSpec = {
	life: [2.4, 3.8],
	size: [1.4, 4.2],
	sizeJitter: [0.85, 1.2],
	rise: 5,
	scatter: 2.2,
	drag: 0.6,
	spread: 1.2,
	wind: [0.25, 0.1],
	spin: 0.5,
	alpha: 0.9,
	fadeIn: 0.08,
	fadeOut: 0.55,
	tone: [1, 0.65],
	flame: false
};

/** The wreck burning: a few small flames licking up out of it. */
export const BURN: SmokeSpec = {
	life: [0.4, 0.75],
	size: [0.9, 0.35],
	sizeJitter: [0.75, 1.15],
	rise: 3,
	scatter: 0.6,
	drag: 0.35,
	spread: 0.9,
	wind: [0.25, 0.1],
	spin: 1.2,
	alpha: 0.5,
	fadeIn: 0.12,
	fadeOut: 0.45,
	tone: [0, 1],
	flame: true
};

/** Its smoke: a dark column that leans with the wind and greys as it climbs. */
export const BURN_SMOKE: SmokeSpec = {
	life: [4.5, 6],
	size: [0.9, 3.4],
	sizeJitter: [0.85, 1.2],
	rise: 2.6,
	scatter: 0.5,
	drag: 1.2,
	spread: 0.7,
	wind: [0.6, 0.25],
	spin: 0.3,
	alpha: 0.7,
	fadeIn: 0.06,
	fadeOut: 0.6,
	tone: [1, 0.35],
	flame: false
};

export const CAR_FIRE = {
	/** Fires burning at once: a fifth takes the oldest's place. */
	fires: { desktop: 3, lowPower: 1 },
	/** Puffs the blast throws at once, of fire and of smoke. */
	fireball: { desktop: 14, lowPower: 8 },
	blastSmoke: { desktop: 10, lowPower: 5 },
	/** Live puffs, at most, of the wreck's flames and its smoke. */
	burn: { desktop: 6, lowPower: 3 },
	burnSmoke: { desktop: 22, lowPower: 10 },
	/** Seconds the wreck burns, then smokes on its own, then is out. */
	burnS: 7,
	smokeS: 13,
	/** Metres above the car's base the fire sits: in it, under the roof. */
	height: 0.8
} as const;

interface Fire {
	readonly fireball: Emitter;
	readonly blastSmoke: Emitter;
	readonly burn: Emitter;
	readonly burnSmoke: Emitter;
	/** Seconds, on the pool's clock, it lit; -Infinity for never. */
	lit: number;
}

export interface CarFires {
	readonly system: SmokeSystem;
	/** Puffs it can show at once: two triangles each. */
	readonly capacity: number;
	/** A car blows at `at` (its base) at `now` (seconds). */
	ignite(at: { readonly x: number; readonly y: number; readonly z: number }, now: number): void;
	/** A car burning on its fuse (#1853), `key` at `at`, this frame. Stub: the tests come first. */
	smoulder(
		key: unknown,
		at: { readonly x: number; readonly y: number; readonly z: number },
		now: number
	): void;
	/** A step of `dt` seconds ending at `now`. */
	step(now: number, dt: number): void;
	/** Whether anything is in the air or burning. */
	readonly busy: boolean;
	/** A new run: every fire out at once. */
	reset(): void;
}

const place = (e: Emitter, x: number, y: number, z: number) => {
	e.x = x;
	e.y = y;
	e.z = z;
};

export function createCarFires({
	lowPower,
	rnd
}: {
	lowPower: boolean;
	rnd: () => number;
}): CarFires {
	const tier = lowPower ? 'lowPower' : 'desktop';
	const n = CAR_FIRE.fires[tier];
	const caps = {
		fireball: CAR_FIRE.fireball[tier],
		blastSmoke: CAR_FIRE.blastSmoke[tier],
		burn: CAR_FIRE.burn[tier],
		burnSmoke: CAR_FIRE.burnSmoke[tier]
	};
	const capacity = n * (caps.fireball + caps.blastSmoke + caps.burn + caps.burnSmoke);
	const system = createSmokeSystem(capacity, rnd);
	const at = { at: { x: 0, y: 0, z: 0 }, on: false };
	const avg = (s: SmokeSpec) => (s.life[0] + s.life[1]) / 2;
	const fires: Fire[] = [];
	for (let i = 0; i < n; i++)
		fires.push({
			fireball: addEmitter(system, FIREBALL, { ...at, cap: caps.fireball }),
			blastSmoke: addEmitter(system, BLAST_SMOKE, { ...at, cap: caps.blastSmoke }),
			burn: addEmitter(system, BURN, {
				...at,
				cap: caps.burn,
				rate: steadyRate(caps.burn, avg(BURN), 0.85)
			}),
			burnSmoke: addEmitter(system, BURN_SMOKE, {
				...at,
				cap: caps.burnSmoke,
				rate: steadyRate(caps.burnSmoke, avg(BURN_SMOKE), 0.9)
			}),
			lit: -Infinity
		});
	return {
		system,
		capacity,
		ignite(p, now) {
			// The oldest fire, or one never lit.
			let fire = fires[0]!;
			for (const f of fires) if (f.lit < fire.lit) fire = f;
			fire.lit = now;
			const y = p.y + CAR_FIRE.height;
			for (const e of [fire.fireball, fire.blastSmoke, fire.burn, fire.burnSmoke]) {
				place(e, p.x, y, p.z);
				e.carry = 0;
			}
			// The blast: all at once, the smoke a moment behind the flame.
			for (let i = 0; i < caps.fireball; i++) spawn(system, fire.fireball, now);
			for (let i = 0; i < caps.blastSmoke; i++)
				spawn(system, fire.blastSmoke, now + 0.08 + 0.2 * rnd());
			fire.burn.on = true;
			fire.burnSmoke.on = true;
		},
		smoulder() {},
		step(now, dt) {
			for (const f of fires) {
				f.burn.on = now - f.lit < CAR_FIRE.burnS;
				f.burnSmoke.on = now - f.lit < CAR_FIRE.smokeS;
			}
			stepSmoke(system, now, dt);
		},
		get busy() {
			return system.liveCount > 0 || fires.some((f) => f.burnSmoke.on);
		},
		reset() {
			for (const f of fires) {
				f.lit = -Infinity;
				f.burn.on = false;
				f.burnSmoke.on = false;
			}
			// Every puff let go: a sweep far past any life.
			stepSmoke(system, Number.MAX_SAFE_INTEGER / 2, 0);
		}
	};
}
