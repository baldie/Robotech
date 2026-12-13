/**
 * The walked tram (#1016) on the run's fixed steps: the pilot walks from a
 * station's island into a train whose doors have opened, stands in its car
 * and is carried with it to the next station, walks out onto that island,
 * and back in; and stands in a doorway as the doors close, which open again
 * rather than trap or push them. Shared by trams.run.test.ts (a sample) and
 * its sweep (both trains, a whole round of every station, both ways).
 */
import { expect } from 'vitest';
import { cityProxies } from './biome';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { STEP_MS } from '../loop';
import { defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot/index';
import { PILOT, turnBetween, type FootIntent } from '../onfoot/pilot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import {
	levelsOf,
	macrossCity,
	PLATFORM_EDGE,
	platformTop,
	trackSide,
	trackZ,
	TRAM,
	type Track
} from './levels';
import {
	doorSide,
	doorSpans,
	NO_HOLDS,
	TRAM_DOORS,
	tramFrame,
	tramState,
	type TramState
} from './trams';

export const city = macrossCity(7);
export const tram = levelsOf(city).tram!;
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

export const RULES: RunRules = {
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
	foot: { tuning: PILOT, world, code: onFootCode, tram, tramRide: 'walk' }
};

/** A rider: the run, the intent it walks with, and a step. */
export interface Rider {
	run: Run;
	intent: FootIntent;
	step(): void;
	/** The train on `track` now. */
	train(track: Track): TramState;
}

/**
 * The machine parked in Guardian on the street, the pilot on station `i`'s
 * island, on track `k`'s half. `early`: the run's clock set on to this many
 * seconds before that train next arrives there, so a sample waits little.
 */
export function rider(k: Track, i: number, early: number | null = null): Rider {
	let first = true;
	const self: Rider = {
		run: null as unknown as Run,
		intent: onFootCode.STAND_STILL,
		step() {
			self.run = stepRun(self.run, input, RULES).run;
			checkClear(self.run);
		},
		train: (track) =>
			tramState(tram, track, self.run.clock / 1000, self.run.tramHolds?.[track] ?? 0)
	};
	const input: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		transform: () => {
			const t = first;
			first = false;
			return t;
		},
		exit: () => false,
		foot: () => self.intent
	};
	let run = createRun(RULES, 'deck');
	for (let n = 0; n < (8 * 1000) / STEP_MS; n++) run = stepRun(run, input, RULES).run;
	expect(run.mode).toMatchObject({ form: 'guardian', grounded: true });
	const s = tram.stations[i]!;
	const pilot = onFootCode.createPilot(
		{ x: (s.x0 + s.x1) / 2 + doorMiddle(2), y: platformTop(tram), z: islandZ(k) },
		trackSide(k) > 0 ? 0 : Math.PI
	);
	let clock = run.clock;
	if (early !== null) {
		let t = run.clock / 1000;
		while (!(tramState(tram, k, t).stop === i && tramState(tram, k, t).dwell < 0.1)) t += 0.05;
		clock = Math.max(run.clock, Math.round((t - early) * (1000 / STEP_MS)) * STEP_MS);
	}
	self.run = { ...run, clock, foot: pilot, footBefore: pilot };
	return self;
}

/** Where on the island a pilot waits for track `k`'s train: a metre from its edge. */
export const islandZ = (k: Track) => tram.z + trackSide(k) * (PLATFORM_EDGE - 1);

/** Door `d`'s middle along x from its train's middle. */
export const doorMiddle = (d: number) => {
	const s = doorSpans()[d]!;
	return (s.a + s.b) / 2;
};

/** The pilot is never inside a car's solid: no wall, leaf or end in their body. */
function checkClear(run: Run) {
	const p = run.foot?.position;
	if (!p) return;
	const frame = tramFrame(tram, run.clock / 1000, run.tramHolds ?? NO_HOLDS);
	for (const s of frame.solids) {
		const b = s.box;
		if (b.center.y + b.half.y <= p.y + PILOT.stepUp || b.center.y - b.half.y >= p.y + 1.6) continue;
		const dx = Math.max(0, Math.abs(p.x - b.center.x) - b.half.x);
		const dz = Math.max(0, Math.abs(p.z - b.center.z) - b.half.z);
		// Asked only when it fails: an expect per solid per step was most of the sweep's time.
		const d = Math.hypot(dx, dz);
		if (d <= PILOT.radius - 0.03)
			expect(d, `the pilot in a car's solid at ${JSON.stringify(p)}`).toBeGreaterThan(
				PILOT.radius - 0.03
			);
	}
}

/** Steps until `done`, failing past `seconds`. */
export function until(r: Rider, done: () => boolean, seconds: number, what: string) {
	for (let n = 0; n < (seconds * 1000) / STEP_MS; n++) {
		if (done()) return;
		r.step();
	}
	expect(done(), what).toBe(true);
}

/** Walks the pilot to (x, z) as the stick would: turned toward it, at a jog. */
export function walkTo(
	r: Rider,
	at: () => { x: number; z: number },
	seconds: number,
	what: string
) {
	const near = () => {
		const p = r.run.foot!.position;
		const t = at();
		return Math.hypot(t.x - p.x, t.z - p.z) < 0.2;
	};
	for (let n = 0; n < (seconds * 1000) / STEP_MS && !near(); n++) {
		const p = r.run.foot!;
		const t = at();
		const turn = turnBetween(p.yaw, Math.atan2(t.x - p.position.x, t.z - p.position.z));
		r.intent = {
			...onFootCode.STAND_STILL,
			turn,
			forward: Math.min(1, Math.hypot(t.x - p.position.x, t.z - p.position.z) * 0.8)
		};
		r.step();
	}
	r.intent = onFootCode.STAND_STILL;
	expect(near(), what).toBe(true);
}

/** Whether the pilot stands in track `k`'s car: on its floor, inside its sides. */
export function inCar(r: Rider, k: Track): boolean {
	const p = r.run.foot!.position;
	return (
		Math.abs(p.z - trackZ(tram, k)) < TRAM.car.width / 2 - PILOT.radius &&
		Math.abs(p.y - platformTop(tram)) < 1e-6 &&
		r.run.foot!.grounded
	);
}

/** Whether the pilot stands on station `i`'s island. */
export function onIsland(r: Rider, i: number): boolean {
	const p = r.run.foot!.position;
	const s = tram.stations[i]!;
	return (
		Math.abs(p.z - tram.z) < PLATFORM_EDGE &&
		p.x >= s.x0 &&
		p.x <= s.x1 &&
		Math.abs(p.y - platformTop(tram)) < 1e-6
	);
}

/** Waits on the island for track `k`'s train to stand at station `i` with its doors open and time to board. */
export function waitForDoors(r: Rider, k: Track, i: number) {
	until(
		r,
		() => {
			const s = r.train(k);
			return s.stop === i && s.doors === 1 && s.dwell < TRAM_DOORS.closeAt - 2.5;
		},
		400,
		`track ${k}'s train open at station ${i}`
	);
}

/** Walks in through door `d` to the car's middle. */
export function board(r: Rider, k: Track, d = 2) {
	const x = () => r.train(k).x + doorMiddle(d);
	walkTo(r, () => ({ x: x(), z: tram.z + trackSide(k) * (PLATFORM_EDGE - 0.5) }), 6, 'to the door');
	walkTo(r, () => ({ x: x(), z: trackZ(tram, k) }), 6, 'into the car');
	expect(inCar(r, k), `in track ${k}'s car`).toBe(true);
}

/** Walks out through door `d` onto the island. */
export function alight(r: Rider, k: Track, i: number, d = 2) {
	const x = () => r.train(k).x + doorMiddle(d);
	walkTo(r, () => ({ x: x(), z: islandZ(k) }), 6, 'out of the car');
	expect(onIsland(r, i), `on station ${i}'s island`).toBe(true);
}

/**
 * Rides track `k`'s train from the station it stands at to the next: still,
 * carried every step exactly as the train goes, never sliding or falling.
 * Returns the station it arrives at, its doors open; or, given fewer
 * `seconds` than the leg takes, null once they are up, the train gone.
 */
export function ride(r: Rider, k: Track, seconds = 200): number | null {
	const from = r.train(k).stop;
	// Let the walk's way die away first.
	for (let n = 0; n < 30; n++) r.step();
	let offset = r.run.foot!.position.x - r.train(k).x;
	let left = false;
	let fastest = 0;
	for (let n = 0; n < (seconds * 1000) / STEP_MS; n++) {
		r.step();
		const s = r.train(k);
		const p = r.run.foot!.position;
		expect(p.x - s.x, 'carried with the car').toBeCloseTo(offset, 4);
		expect(inCar(r, k), 'standing in the car').toBe(true);
		offset = p.x - s.x;
		fastest = Math.max(fastest, Math.abs(s.v));
		if (s.stop < 0) left = true;
		if (left && s.stop >= 0 && s.stop !== from && s.doors === 1) break;
	}
	expect(left).toBe(true);
	if (seconds < 200) return null;
	expect(fastest).toBeGreaterThan(5);
	const to = r.train(k).stop;
	expect(to).toBeGreaterThanOrEqual(0);
	expect(to).not.toBe(from);
	return to;
}

/**
 * The doors closing on the pilot (#1016): stood on the threshold of door `d`
 * as they start to close, they open again and wait, the pilot is never moved
 * and the train never goes; stepped in, the doors shut and it leaves.
 */
export function doorOnPilot(r: Rider, k: Track, i: number, d = 2, seconds = 15) {
	waitForDoors(r, k, i);
	const x = () => r.train(k).x + doorMiddle(d);
	const side = doorSide(k);
	walkTo(
		r,
		() => ({ x: x(), z: trackZ(tram, k) + side * (TRAM.car.width / 2) }),
		6,
		'onto the threshold'
	);
	for (let n = 0; n < 60; n++) r.step();
	const stood = { ...r.run.foot!.position };
	const holds = r.run.tramHolds?.[k] ?? 0;
	// When the doors would close, they wait instead: held.
	until(r, () => (r.run.tramHolds?.[k] ?? 0) > holds, 10, 'the doors held as they would close');
	for (let n = 0; n < (seconds * 1000) / STEP_MS; n++) {
		r.step();
		const s = r.train(k);
		expect(s.stop, 'the train waits').toBe(i);
		expect(s.doors, 'the doors never shut on the pilot').toBeGreaterThan(0.2);
		const p = r.run.foot!.position;
		expect(Math.hypot(p.x - stood.x, p.z - stood.z), 'the pilot is not pushed').toBeLessThan(5e-3);
	}
	walkTo(r, () => ({ x: x(), z: trackZ(tram, k) }), 6, 'into the car');
	until(r, () => r.train(k).stop < 0, 30, 'the train leaves');
	expect(inCar(r, k)).toBe(true);
}
