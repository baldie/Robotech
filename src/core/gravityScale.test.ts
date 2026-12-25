import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from './collision/graze';
import { box } from './collision/proxy';
import type { FlightState } from './flight/model';
import {
	createMode,
	defaultGuardianTuning,
	stepGuardian,
	tapForm,
	type GuardianTuning,
	type GuardianWorld,
	type ModeState
} from './guardian/guardian';
import { defaultHopTuning } from './guardian/hop';
import { createCasingPool, ejectCasing, stepCasings, type CasingStrike } from './gun/casings';
import type { InputIntent } from './input/intent';
import { STEP_MS } from './loop';

/** Gravity fixed at 2.0x (#3022): the falls the slider (#2848) gave at that setting, for everybody. */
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
function drop(
	mode: ModeState,
	height: number,
	first = still,
	then = still,
	tuning: GuardianTuning = defaultGuardianTuning
) {
	let craft = from(height);
	const heights: number[] = [];
	for (let t = 0; t < 600; t++) {
		const step = stepGuardian(mode, craft, t ? then : first, STEP_MS, tuning, world);
		({ mode, craft } = step);
		heights.push(craft.position.y);
		if (step.landed !== null) break;
	}
	return heights;
}
const seconds = (heights: number[]) => (heights.length * STEP_MS) / 1000;

describe('everybody falls at 2.0x (#3022, David: "Keep gravity at 2")', () => {
	it('a Battloid from 60 m is down in 1.13 s', () => {
		expect(seconds(drop(battloid, 60))).toBeCloseTo(1.13, 2);
	});

	it('a Guardian from 60 m is down in 2.33 s, and on its thrusters climbs as it always did', () => {
		expect(seconds(drop(guardian, 60))).toBeCloseTo(2.33, 2);
		const boost = { ...still, boost: true };
		// Ten seconds of thrust against the city's own 9.81 m/s^2.
		expect(drop(guardian, 60, boost, boost).at(-1)).toBeCloseTo(520.27, 1);
	});

	it('a Battloid is back on its feet 1.33 s after a hop', () => {
		const tuning = { ...defaultGuardianTuning, hop: defaultHopTuning };
		const stood = drop(battloid, 12).at(-1)!;
		const hop = drop(
			{ ...battloid, grounded: true },
			stood,
			{ ...still, hop: true },
			still,
			tuning
		);
		expect(seconds(hop)).toBeCloseTo(1.33, 2);
	});

	it('spent brass from a port 8 m up strikes the street in 1.08 s', () => {
		const pool = createCasingPool(4);
		ejectCasing(pool, { x: 0, y: 8, z: 0 }, { x: 1, y: 0, z: 0 }, 0, () => 0.5);
		const strikes: CasingStrike[] = [];
		let ticks = 0;
		while (!strikes.length && ticks++ < 600) stepCasings(pool, STEP_MS / 1000, strikes);
		expect((ticks * STEP_MS) / 1000).toBeCloseTo(1.08, 2);
	});
});

describe('the slider is gone (#3022)', () => {
	const root = new URL('../../', import.meta.url);
	const read = (path: string) => readFileSync(new URL(path, root), 'utf-8');

	it('the menu has no gravity row', () => {
		expect(/id="gravity|settings-slider/.exec(read('index.html'))?.[0]).toBeUndefined();
	});

	it('nothing the page runs reads or writes the value a device saved', () => {
		const code = readdirSync(new URL('src/', root), { recursive: true, encoding: 'utf-8' })
			.map((f) => `src/${f.replaceAll('\\', '/')}`)
			.filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
		// The walk saw the game, so an empty answer means something.
		expect(code).toContain('src/main.ts');
		const saved = [...code, 'index.html'].filter((f) => read(f).includes('robotech.gravity'));
		expect(saved).toEqual([]);
	});
});
