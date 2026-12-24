import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from './collision/graze';
import { box } from './collision/proxy';
import type { FlightState } from './flight/model';
import { GRAVITY, gravityLabel, gravityScaleOf, loadGravity, saveGravity } from './gravityScale';
import {
	createMode,
	defaultGuardianTuning,
	stepGuardian,
	tapForm,
	type GuardianWorld,
	type ModeState
} from './guardian/guardian';
import { createCasingPool, ejectCasing, stepCasings, type CasingStrike } from './gun/casings';
import type { InputIntent } from './input/intent';
import { STEP_MS } from './loop';

/** The gravity slider (#2848): the same drop and the same round, at several settings. */
const SETTINGS = [0.5, 1, 1.5, 2, 3];
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const world: GuardianWorld = {
	graze: passThrough,
	grazeRadius: defaultGrazeTuning.radius,
	ground: [box({ x: 0, y: -30, z: 0 }, { x: 2000, y: 30, z: 2000 })],
	minSpeed: 40
};
const still: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
const guardian: ModeState = { ...tapForm(createMode()), progress: 1 };
const battloid: ModeState = { ...guardian, form: 'battloid', stand: 1 };
const from = (height: number): FlightState => ({
	position: { x: 0, y: height, z: 0 },
	orientation: { x: 0, y: 0, z: 0, w: 1 },
	speed: 0
});

/** `mode` let go at `height`: every pivot height till it lands, or for ten seconds. */
function drop(mode: ModeState, height: number, weight?: number, intent = still) {
	let craft = from(height);
	const heights: number[] = [];
	for (let t = 0; t < 600; t++) {
		const step = stepGuardian(mode, craft, intent, STEP_MS, defaultGuardianTuning, {
			...world,
			...(weight === undefined ? {} : { weight })
		});
		({ mode, craft } = step);
		heights.push(craft.position.y);
		if (step.landed !== null) break;
	}
	return heights;
}

/** One casing out of a port 8 m up: every height till it first strikes. */
function brass(scale?: number) {
	const pool = createCasingPool(4);
	ejectCasing(pool, { x: 0, y: 8, z: 0 }, { x: 1, y: 0, z: 0 }, 0, () => 0.5);
	const heights: number[] = [];
	const strikes: CasingStrike[] = [];
	while (!strikes.length && heights.length < 600) {
		stepCasings(pool, STEP_MS / 1000, strikes, undefined, false, scale);
		heights.push(pool.casings.find((c) => c.live)!.y);
	}
	return heights;
}

const falling = (ticks: number[]) => ticks.every((n, i) => i === 0 || n < ticks[i - 1]!);

describe('more gravity, less time to the ground (#2848)', () => {
	it.each([
		['a Guardian', guardian],
		['a Battloid', battloid]
	])('%s dropped from the same height', (_, mode) => {
		expect(falling(SETTINGS.map((s) => drop(mode, 60, s).length))).toBe(true);
	});

	it('brass from the same shot', () => {
		expect(falling(SETTINGS.map((s) => brass(s).length))).toBe(true);
	});

	it('at 1.0x both fall exactly as with no slider, height for height', () => {
		expect(drop(guardian, 60, 1)).toEqual(drop(guardian, 60));
		expect(drop(battloid, 60, 1)).toEqual(drop(battloid, 60));
		expect(brass(1)).toEqual(brass());
	});

	it('a Guardian on its thrusters hovers the same at any setting', () => {
		const boost = { ...still, boost: true };
		expect(drop(guardian, 60, 3, boost)).toEqual(drop(guardian, 60, undefined, boost));
	});
});

describe('the slider’s number (#2848)', () => {
	it('keeps to its steps and its range, and back to 1 exactly', () => {
		expect(gravityScaleOf(0.1 * 3 + 0.7)).toBe(1);
		expect(gravityScaleOf(1.26)).toBe(1.3);
		expect(gravityScaleOf(99)).toBe(GRAVITY.max);
		expect(gravityScaleOf(0)).toBe(GRAVITY.min);
		for (const x of [NaN, Infinity, '2', null]) expect(gravityScaleOf(x)).toBe(1);
		expect(gravityLabel(1)).toBe('1.0x');
	});

	it('is kept on the device, and a missing, corrupt or blocked store reads as 1', () => {
		const kept = new Map<string, string>();
		const store = {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v)
		};
		expect(loadGravity(store)).toBe(1);
		saveGravity(store, 1.7);
		expect(loadGravity(store)).toBe(1.7);
		expect(loadGravity({ ...store, getItem: () => 'junk' })).toBe(1);
		const blocked = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			}
		};
		expect(loadGravity(blocked)).toBe(1);
		expect(() => saveGravity(blocked, 2)).not.toThrow();
	});
});
