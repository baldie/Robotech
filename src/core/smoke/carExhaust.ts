/**
 * A car's tailpipe (#1334) on the soft smoke system (#402): light grey puffs
 * while the driven car pulls away or climbs to speed, heavier, darker and
 * more of them from a van or a truck. Engine-free; render/city/driveView.ts
 * draws the pool in the cel puff look every smoke shares (#1303).
 *
 * Render only reads: the source is the core drive record (`run.drive`): its
 * class and `gas`, how hard the engine pulled its last step. Nothing here
 * changes the run. The pool steps on the run's clock and draws from a
 * seeded() stream, so the same run smokes the same.
 *
 * One car drives at once, so one source: two emitters (the light smoke and
 * the heavy), puffs laid by hand at the class's rate times the gas, each
 * born where the tailpipe is that instant, so a moving car leaves a trail.
 *
 * Taste call (colour-lighting): sizes, rates and tones are a guess, not yet
 * seen by David.
 */
import type { CarClass } from '../drive/drive';
import {
	addEmitter,
	createSmokeSystem,
	spawn,
	stepSmoke,
	type Emitter,
	type SmokeSpec,
	type SmokeSystem
} from './system';

/** A car's or a sedan's: small pale puffs that thin out in a second. */
export const LIGHT_EXHAUST: SmokeSpec = {
	life: [0.55, 1],
	size: [0.1, 0.45],
	sizeJitter: [0.8, 1.15],
	rise: 0.45,
	scatter: 0.35,
	drag: 0.35,
	spread: 0.04,
	wind: [0.3, 0.12],
	spin: 0.8,
	alpha: 0.4,
	fadeIn: 0.08,
	fadeOut: 0.4,
	tone: [0.05, 0],
	flame: false
};

/** A van's or a truck's: bigger, sootier, longer-lived puffs. */
export const HEAVY_EXHAUST: SmokeSpec = {
	life: [0.9, 1.6],
	size: [0.16, 0.85],
	sizeJitter: [0.85, 1.2],
	rise: 0.6,
	scatter: 0.45,
	drag: 0.45,
	spread: 0.06,
	wind: [0.3, 0.12],
	spin: 0.6,
	alpha: 0.7,
	fadeIn: 0.06,
	fadeOut: 0.5,
	tone: [0.55, 0.3],
	flame: false
};

export const CAR_EXHAUST = {
	/** Live puffs at most, both emitters together: two triangles each. */
	puffs: { desktop: 24, lowPower: 12 },
	/** Puffs a second at full throttle, by class. The Cyclone burns protoculture: no smoke. */
	rate: { car: 7, sedan: 8, van: 15, cyclone: 0 } as Readonly<Record<CarClass, number>>,
	/** Flooring it (#1393): this much more smoke at full boost, the engine in the red. */
	boost: 0.8,
	/** Below this much gas, nothing: a feathered pedal does not smoke. */
	minGas: 0.1,
	/** The tailpipe: metres above the car's base, and its share of the half-width to the right. */
	height: 0.32,
	side: 0.45,
	/** Metres behind the rear bumper a puff is born. */
	behind: 0.1
} as const;

/** The smoke a class makes: the van's is the heavy one. */
export const exhaustSpec = (cls: CarClass): SmokeSpec =>
	cls === 'van' ? HEAVY_EXHAUST : LIGHT_EXHAUST;

/**
 * Puffs a second from a car of `cls` pulling with `gas` (0..1): none below
 * CAR_EXHAUST.minGas; thicker by `boost` (0..1, the car record's, #1393).
 */
export function exhaustRate(cls: CarClass, gas: number, boost = 0): number {
	if (!(gas >= CAR_EXHAUST.minGas)) return 0;
	const b = Math.min(1, Math.max(0, boost));
	return CAR_EXHAUST.rate[cls] * Math.min(1, gas) * (1 + CAR_EXHAUST.boost * b);
}

/** Where a car's tailpipe is: behind its rear bumper, low, a little to the right. */
export function tailpipe(car: {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly heading: number;
	readonly hw: number;
	readonly hd: number;
}): { x: number; y: number; z: number } {
	const s = Math.sin(car.heading),
		c = Math.cos(car.heading);
	// The nose is (s, c), the right (c, -s).
	const back = car.hd + CAR_EXHAUST.behind;
	const right = car.hw * CAR_EXHAUST.side;
	return {
		x: car.x - s * back + c * right,
		y: car.y + CAR_EXHAUST.height,
		z: car.z - c * back - s * right
	};
}

/** The driven car, as the tailpipe reads it: where its pipe is, its class and its gas. */
export interface ExhaustSource {
	readonly at: { readonly x: number; readonly y: number; readonly z: number };
	readonly cls: CarClass;
	readonly gas: number;
	/** Flooring it (#1393), 0..1; absent reads as 0. */
	readonly boost?: number;
}

export interface CarExhaust {
	readonly system: SmokeSystem;
	/** Puffs it can show at once: two triangles each. */
	readonly capacity: number;
	/** A step of `dt` seconds ending at `now`: puffs from `source` (null: no car pulling). */
	step(now: number, dt: number, source: ExhaustSource | null): void;
	/** Whether anything is in the air. */
	readonly busy: boolean;
	/** A new run: every puff gone. */
	reset(): void;
}

export function createCarExhaust({
	lowPower,
	rnd
}: {
	lowPower: boolean;
	rnd: () => number;
}): CarExhaust {
	const capacity = CAR_EXHAUST.puffs[lowPower ? 'lowPower' : 'desktop'];
	const system = createSmokeSystem(capacity, rnd);
	const at = { x: 0, y: 0, z: 0 };
	const light = addEmitter(system, LIGHT_EXHAUST, { at, cap: capacity, on: false });
	const heavy = addEmitter(system, HEAVY_EXHAUST, { at, cap: capacity, on: false });
	let carry = 0;
	return {
		system,
		capacity,
		step(now, dt, source) {
			// The emitters' rates are 0: stepSmoke only lets the dead go.
			stepSmoke(system, now, dt);
			const rate = source ? exhaustRate(source.cls, source.gas, source.boost) : 0;
			if (!source || rate <= 0 || dt <= 0) {
				carry = 0;
				return;
			}
			const e: Emitter = source.cls === 'van' ? heavy : light;
			e.x = source.at.x;
			e.y = source.at.y;
			e.z = source.at.z;
			carry += rate * dt;
			while (carry >= 1) {
				carry -= 1;
				if (spawn(system, e, now - carry / rate) < 0) {
					carry = Math.min(carry, 1);
					break;
				}
			}
		},
		get busy() {
			return system.liveCount > 0;
		},
		reset() {
			carry = 0;
			// Every puff let go: a sweep far past any life.
			stepSmoke(system, Number.MAX_SAFE_INTEGER / 2, 0);
		}
	};
}
