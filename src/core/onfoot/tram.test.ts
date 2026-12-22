import { describe, expect, it } from 'vitest';
import { cityProxies } from '../city/biome';
import {
	levelsOf,
	macrossCity,
	PLATFORM_EDGE,
	platformTop,
	trackZ,
	TRAIN_LENGTH,
	TRAM,
	type Track
} from '../city/levels';
import { tramState } from '../city/trams';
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
import { USE_FACING } from './facing';
import { ridingPilot, tramBoarding, tramSpot, TRAM_RIDE } from './tram';

/**
 * Riding the tram the classic way (#932, `?tramride=classic` since #1016) on
 * the run's fixed tick: the pilot on a station's island boards a train while
 * it waits there, rides it to another station standing in its car, carried
 * with it every step, and gets off there onto the island, on the Use key each
 * way. The standard tram is walked: core/city/trams.run.test.ts.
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
	foot: {
		tuning: PILOT,
		world,
		code: onFootCode,
		tram: withTram ? tram : null,
		tramRide: 'classic'
	}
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

/** The machine parked in Guardian on the street, the pilot on station 0's island, on its +z half. */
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
			z: tram.z + 1
		},
		0
	);
	return { run: { ...run, foot: pilot, footBefore: pilot }, input, use };
}

const stopNow = (run: Run, track: Track) => tramState(tram, track, run.clock / 1000).stop;

describe('riding the tram (#932)', () => {
	it('is behind ?tramride=classic (#1016); walking is standard, ?tramride=off the kill switch', () => {
		expect(pickTramRide('')).toBe('walk');
		expect(pickTramRide('?tramride=classic')).toBe('classic');
		expect(pickTramRide('?tramride=off')).toBe('off');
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
		// Use: aboard, in a car, at its floor.
		use.now = true;
		const clock = run.clock;
		step();
		expect(run.tramRide).toBeTruthy();
		const ride = run.tramRide!;
		const track = ride.track ?? 0;
		// The stop it waits at on the step the press landed.
		const from = tramState(tram, track, run.clock / 1000).stop;
		expect(from).toBeGreaterThanOrEqual(0);
		expect(run.clock).toBe(clock + STEP_MS);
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
			const { x } = tramState(tram, track, run.clock / 1000);
			expect(p.x).toBeCloseTo(x + ride.dx, 6);
			expect(p.z).toBeCloseTo(trackZ(tram, track) + ride.dz, 6);
			expect(p.y).toBeCloseTo(platformTop(tram), 6);
			expect(run.foot!.grounded).toBe(true);
			// No step jumps further than the train goes in one.
			expect(Math.abs(p.x - was.x)).toBeLessThanOrEqual((TRAM.speed * STEP_MS) / 1000 + 1e-6);
			if (Math.abs(p.x - was.x) > 0) moved = true;
			if (stopNow(run, track) < 0) left = true;
			expect(run.tramRide).toBeTruthy();
			if (left && stopNow(run, track) >= 0 && stopNow(run, track) !== from) break;
		}
		expect(moved).toBe(true);
		const to = stopNow(run, track);
		expect(to).not.toBe(from);
		expect(to).toBeGreaterThanOrEqual(0);
		expect(tramNow(run, r)).toBe('alight');
		// Use at the stop: off, onto that station's island.
		use.now = true;
		step();
		expect(run.tramRide ?? null).toBeNull();
		const s = tram.stations[to]!;
		const p = run.foot!.position;
		expect(p.x).toBeGreaterThanOrEqual(s.x0);
		expect(p.x).toBeLessThanOrEqual(s.x1);
		expect(Math.abs(p.z - tram.z)).toBeLessThan(PLATFORM_EDGE - PILOT.radius);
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
			tramBoarding(tram, onFootCode.createPilot({ x, y, z: tram.z + dz }, 0), 1000);
		const mid = (s.x0 + s.x1) / 2;
		// Track 0's train waits at station 0 from the start: boarded from the island's -z half.
		expect(at(mid, platformTop(tram), -1)).toMatchObject({ track: 0 });
		expect(at(mid + TRAIN_LENGTH / 2 + 2, platformTop(tram), -1)).toBeNull();
		expect(at(mid, 0, -1)).toBeNull();
		expect(at(mid, platformTop(tram), -(PLATFORM_EDGE + TRAM.car.width + 3))).toBeNull();
		// Running between stations, nobody boards.
		expect(
			tramBoarding(
				tram,
				onFootCode.createPilot({ x: mid, y: platformTop(tram), z: tram.z - 1 }, 0),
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

describe('boarding faces the train (#1175)', () => {
	it('no Board and no boarding with the back to the waiting train; turned to it, both', () => {
		const r = rules();
		const facing: RunRules = { ...r, foot: { ...r.foot!, facing: USE_FACING } };
		const { input, use, run: start } = onPlatform(facing);
		// On the island's +z half, so the +z track's train; heading π turns the back to it.
		const turn = (run: Run, heading: number): Run => {
			const foot = { ...run.foot!, facing: heading, yaw: heading };
			return { ...run, foot, footBefore: foot };
		};
		let run = turn(start, Math.PI);
		let waited = 0;
		// Until the +z train waits (track 1): the -z one, which heading π faces, may wait first.
		while (tramBoarding(tram, run.foot!, run.clock + STEP_MS)?.track !== 1) {
			run = turn(stepRun(run, input, facing).run, Math.PI);
			expect(++waited).toBeLessThan((300 * 1000) / STEP_MS);
		}
		expect(tramNow(run, facing)).toBeNull();
		expect(tramNow(run, r)).toBe('board');
		use.now = true;
		const ignored = stepRun(run, input, facing).run;
		expect(ignored.tramRide ?? null).toBeNull();
		const faced = turn(run, 0);
		expect(tramNow(faced, facing)).toBe('board');
		use.now = true;
		expect(stepRun(faced, input, facing).run.tramRide).toBeTruthy();
	});
});

describe('no jumping on the classic ride (#1137)', () => {
	it('a jump press riding does nothing: on the floor, where they stand in the car', () => {
		const t = (() => {
			let s = 0;
			while (tramState(tram, 0, s).stop < 0 || tramState(tram, 0, s).dwell > 1) s += 0.25;
			return s;
		})();
		const station = tram.stations[tramState(tram, 0, t).stop]!;
		const at = createPilotOn((station.x0 + station.x1) / 2, tram.z - 1);
		const ride = tramBoarding(tram, at, t * 1000)!;
		expect(ride).toBeTruthy();
		let p = ridingPilot(tram, ride, at, onFootCode.STAND_STILL, t * 1000, STEP_MS, PILOT);
		for (let n = 1; n < (20 * 1000) / STEP_MS; n++) {
			const ms = t * 1000 + n * STEP_MS;
			p = ridingPilot(tram, ride, p, { ...onFootCode.STAND_STILL, jump: true }, ms, STEP_MS, PILOT);
			expect(p.grounded).toBe(true);
			expect(p.vy).toBe(0);
			expect(p.position).toEqual(tramSpot(tram, ride, ms));
		}
	});
});

function createPilotOn(x: number, z: number) {
	return onFootCode.createPilot({ x, y: platformTop(tram), z }, 0);
}
