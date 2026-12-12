import { describe, expect, it } from 'vitest';
import { cityProxies } from '../city/biome';
import {
	levelsOf,
	macrossCity,
	PLATFORM_EDGE,
	platformTop,
	TRAIN_LENGTH,
	TRAM,
	trainState
} from '../city/levels';
import { pickTramRide } from '../city/pick';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { STEP_MS } from '../loop';
import { defaultMissionTuning } from '../mission/sequencer';
import {
	bodiesOf,
	createRun,
	stepRun,
	tramNow,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import * as onFootCode from './index';
import { PILOT } from './pilot';
import { tramBoarding, TRAM_RIDE } from './tram';

/**
 * Riding the tram (#932) on the run's fixed tick: the pilot on a platform
 * boards the train while it waits there, rides it to another station
 * standing in its car, carried with it every step, and gets off there onto
 * the platform by its stair, on the Use key each way.
 */
const city = macrossCity(7);
const tram = levelsOf(city).tram!;
const corridor = cityProxies(city, [], { holdDress: false }).filter(
	(b) => Math.abs(b.center.z - tram.z) < b.half.z + 30
);
const world = {
	near: (x: number, z: number, reach: number) =>
		corridor.filter(
			(b) =>
				Math.abs(b.center.x - x) < b.half.x + reach + 1 &&
				Math.abs(b.center.z - z) < b.half.z + reach + 1
		)
};
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const rules = (withTram = true): RunRules => ({
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	foot: { tuning: PILOT, world, code: onFootCode, tram: withTram ? tram : null }
});

/** A player who presses Transform on the first step, and Use whenever `use.now` is set (consumed). */
function player() {
	let step = -1;
	const use = { now: false };
	const input: RunInput = {
		launch: () => false,
		intent: () => {
			step++;
			return { pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false };
		},
		transform: () => step === 0,
		exit: () => {
			const p = use.now;
			use.now = false;
			return p;
		},
		foot: () => onFootCode.STAND_STILL
	};
	return { input, use };
}

/** The machine parked in Guardian on the street, the pilot on station 0's platform by its stair. */
function onPlatform(r: RunRules): { run: Run; input: RunInput; use: { now: boolean } } {
	const { input, use } = player();
	let run = createRun(r, 'deck');
	for (let i = 0; i < (8 * 1000) / STEP_MS; i++) run = stepRun(run, input, r).run;
	expect(run.mode).toMatchObject({ form: 'guardian', grounded: true });
	const s = tram.stations[0]!;
	const pilot = onFootCode.createPilot(
		{
			x: (s.x0 + s.x1) / 2 + 6,
			y: platformTop(tram),
			z: tram.z + s.stair.side * (PLATFORM_EDGE + 2)
		},
		0
	);
	return { run: { ...run, foot: pilot, footBefore: pilot }, input, use };
}

const stopNow = (run: Run) => trainState(tram, run.clock / 1000).stop;

describe('riding the tram (#932)', () => {
	it('is standard, with ?tramride=off its kill switch', () => {
		expect(pickTramRide('')).toBe(true);
		expect(pickTramRide('?tramride=off')).toBe(false);
	});

	it('boards at a station, rides with the car to the next, and gets off there', () => {
		const r = rules();
		const { input, use, run: start } = onPlatform(r);
		let run = start;
		const step = () => (run = stepRun(run, input, r).run);
		// It stands on the platform, the train away or waiting: wait for it to wait here.
		let waited = 0;
		while (tramNow(run, r) !== 'board') {
			step();
			expect(run.foot!.position.y).toBeCloseTo(platformTop(tram), 3);
			expect(++waited).toBeLessThan((300 * 1000) / STEP_MS);
		}
		// The stop it waits at on the step the press lands.
		const from = trainState(tram, (run.clock + STEP_MS) / 1000).stop;
		expect(from).toBeGreaterThanOrEqual(0);
		// Use: aboard, in a car, at its floor.
		use.now = true;
		step();
		expect(run.tramRide).toBeTruthy();
		const ride = run.tramRide!;
		// In the car, the pilot is the contact step's rider (#971 S3): carried, never pushed off.
		const kinds = bodiesOf(run, run, r).bodies.map((b) => b.kind);
		expect(kinds).toContain('rider');
		expect(kinds).not.toContain('pilot');
		expect(Math.abs(ride.dx)).toBeLessThanOrEqual(TRAIN_LENGTH / 2 - TRAM_RIDE.endRoom + 1e-9);
		expect(Math.abs(ride.dz)).toBeLessThan(TRAM.car.width / 2);
		// Carried with the car every step, never sliding or falling; Use between stops does nothing.
		let moved = false;
		let left = false;
		for (let i = 0; i < (200 * 1000) / STEP_MS; i++) {
			// Use between stops: nothing happens.
			if (i === 2000) {
				expect(tramNow(run, r)).toBe('aboard');
				use.now = true;
			}
			const was = run.foot!.position;
			step();
			const p = run.foot!.position;
			const { x } = trainState(tram, run.clock / 1000);
			expect(p.x).toBeCloseTo(x + ride.dx, 6);
			expect(p.z).toBeCloseTo(tram.z + ride.dz, 6);
			expect(p.y).toBeCloseTo(platformTop(tram), 6);
			expect(run.foot!.grounded).toBe(true);
			// No step jumps further than the train goes in one.
			expect(Math.abs(p.x - was.x)).toBeLessThanOrEqual((TRAM.speed * STEP_MS) / 1000 + 1e-6);
			if (Math.abs(p.x - was.x) > 0) moved = true;
			if (stopNow(run) < 0) left = true;
			expect(run.tramRide).toBeTruthy();
			if (left && stopNow(run) >= 0 && stopNow(run) !== from) break;
		}
		expect(moved).toBe(true);
		const to = stopNow(run);
		expect(to).not.toBe(from);
		expect(to).toBeGreaterThanOrEqual(0);
		expect(tramNow(run, r)).toBe('alight');
		// Use at the stop: off, onto that station's platform by its stair.
		use.now = true;
		step();
		expect(run.tramRide ?? null).toBeNull();
		const s = tram.stations[to]!;
		const p = run.foot!.position;
		expect(p.x).toBeGreaterThanOrEqual(s.x0);
		expect(p.x).toBeLessThanOrEqual(s.x1);
		expect(Math.sign(p.z - tram.z)).toBe(s.stair.side);
		expect(Math.abs(p.z - tram.z)).toBeGreaterThan(PLATFORM_EDGE + PILOT.radius);
		expect(Math.abs(p.z - tram.z)).toBeLessThan(PLATFORM_EDGE + TRAM.platform - PILOT.radius);
		// And stands there as the train goes on without them.
		for (let i = 0; i < (20 * 1000) / STEP_MS; i++) step();
		expect(run.foot!.position.y).toBeCloseTo(platformTop(tram), 3);
		expect(run.foot!.grounded).toBe(true);
		expect(run.foot!.position.x).toBeCloseTo(p.x, 3);
	});

	it('boards nobody beyond the train’s ends, off the platform, or with ?tramride=off', () => {
		const s = tram.stations[0]!;
		// Waiting at station 0 from the start.
		const at = (x: number, y: number, dz: number) =>
			tramBoarding(tram, onFootCode.createPilot({ x, y, z: tram.z + s.stair.side * dz }, 0), 1000);
		const mid = (s.x0 + s.x1) / 2;
		expect(at(mid, platformTop(tram), PLATFORM_EDGE + 2)).toBeTruthy();
		expect(at(mid + TRAIN_LENGTH / 2 + 2, platformTop(tram), PLATFORM_EDGE + 2)).toBeNull();
		expect(at(mid, 0, PLATFORM_EDGE + 2)).toBeNull();
		expect(at(mid, platformTop(tram), PLATFORM_EDGE + TRAM.platform + 3)).toBeNull();
		// Running between stations, nobody boards.
		expect(
			tramBoarding(
				tram,
				onFootCode.createPilot(
					{ x: mid, y: platformTop(tram), z: tram.z + s.stair.side * (PLATFORM_EDGE + 2) },
					0
				),
				(TRAM.dwell + 5) * 1000
			)
		).toBeNull();
		// The kill switch: the press is nobody's, and the pilot stays on the platform.
		const r = rules(false);
		const { input, use, run: start } = onPlatform(r);
		let run = start;
		for (let i = 0; i < (60 * 1000) / STEP_MS; i++) {
			expect(tramNow(run, r)).toBeNull();
			if (i % 60 === 0) use.now = true;
			run = stepRun(run, input, r).run;
			expect(run.tramRide ?? null).toBeNull();
		}
		expect(run.foot!.position.y).toBeCloseTo(platformTop(tram), 3);
	});
});
