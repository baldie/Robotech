import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { STOREY } from '../city/interior';
import { macrossCity } from '../city/levels';
import { DEATH } from '../death/death';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { STEP_MS } from '../loop';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { FALL_DEATH, fatalFall, pickFallDeath } from './fall';
import { fallChecks } from './fall.checks';
import * as onFootCode from './index';
import {
	createPilot,
	PILOT,
	ridePilot,
	STAND_STILL,
	stepPilot,
	type FootIntent,
	type Pilot
} from './pilot';

/** The street, its top at 0. */
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
/** A block 20 m on a side west of x = 0, its roof `h` m up. */
const block = (h: number): Box => box({ x: -10, y: h / 2, z: 0 }, { x: 10, y: h / 2, z: 10 });

/** Steps until it lands (or `max` steps); every step's reported fall, and the last pilot. */
function fallFrom(
	pilot: Pilot,
	boxes: readonly Box[],
	intent: FootIntent = STAND_STILL,
	max = 600
) {
	const falls: number[] = [];
	for (let i = 0; i < max; i++) {
		const step = stepPilot(pilot, i === 0 ? intent : STAND_STILL, STEP_MS, PILOT, boxes);
		pilot = step.pilot;
		if (step.fell != null) falls.push(step.fell);
		if (pilot.grounded && i > 0 && Math.hypot(pilot.vx, pilot.vz) < 1e-3) break;
	}
	return { falls, pilot };
}

/** Just off a block's east edge at its roof's height, in the air, moving east at a walk. */
const offEdge = (h: number): Pilot => ({
	...createPilot({ x: PILOT.radius + 0.05, y: h, z: 0 }, Math.PI / 2),
	vx: 1.5,
	grounded: false
});

describe('fall damage on foot (#1127)', () => {
	it('is three storeys, read from the city’s storey (#1174)', () => {
		expect(FALL_DEATH).toBe(3 * STOREY);
		expect(FALL_DEATH).toBe(12);
	});

	it('12 m or less walks on; more than 12 m is MIA (#1174)', () => {
		for (const [h, dead] of [
			[4, false],
			[8, false],
			[11.9, false],
			[12, false],
			[12.2, true],
			[16, true],
			[40, true]
		] as const) {
			const { falls } = fallFrom(offEdge(h), [street, block(h)]);
			expect(falls.length, `${h} m`).toBe(1);
			expect(falls[0]!, `${h} m`).toBeCloseTo(h, 2);
			expect(fatalFall(falls[0], FALL_DEATH), `${h} m`).toBe(dead);
		}
	});

	it('a jump off the edge is measured from the top of the jump', () => {
		// Jumped from the roof's edge, it comes down from about a metre over it.
		const h = 11.5;
		const start = createPilot({ x: -0.1, y: h, z: 0 }, Math.PI / 2);
		const run = { ...start, vx: 4 };
		const { falls } = fallFrom(run, [street, block(h)], { ...STAND_STILL, jump: true });
		const hop = (PILOT.jumpSpeed * PILOT.jumpSpeed) / (2 * PILOT.gravity);
		expect(falls.length).toBe(1);
		expect(falls[0]!).toBeCloseTo(h + hop, 1);
		expect(fatalFall(falls[0], FALL_DEATH)).toBe(true);
	});

	it('a jump on the spot is a fall of its own height, nothing like three storeys', () => {
		const { falls } = fallFrom(createPilot({ x: 50, y: 0, z: 0 }, 0), [street], {
			...STAND_STILL,
			jump: true
		});
		expect(falls.length).toBe(1);
		expect(falls[0]!).toBeLessThan(1.5);
	});

	it('a fall broken part way by a surface is measured from that surface', () => {
		// A 20 m block with a 10 m awning out from its east face: two falls of 10 m.
		const awning = box({ x: 2, y: 9.9, z: 0 }, { x: 2, y: 0.1, z: 3 });
		const boxes = [street, block(20), awning];
		const first = fallFrom(offEdge(20), boxes);
		expect(first.falls.length).toBe(1);
		expect(first.falls[0]!).toBeCloseTo(10, 2);
		expect(fatalFall(first.falls[0], FALL_DEATH)).toBe(false);
		// Off the awning's far edge to the street: 10 m again, from the awning.
		const off: Pilot = {
			...createPilot({ x: 4 + PILOT.radius + 0.05, y: 10, z: 0 }, Math.PI / 2),
			vx: 1.5,
			grounded: false
		};
		const second = fallFrom(off, boxes);
		expect(second.falls[0]!).toBeCloseTo(10, 2);
		expect(fatalFall(second.falls[0], FALL_DEATH)).toBe(false);
		// Without the awning, the same step off is MIA.
		const straight = fallFrom(offEdge(20), [street, block(20)]);
		expect(fatalFall(straight.falls[0], FALL_DEATH)).toBe(true);
	});

	it('riding a lift car down a shaft is never a fall', () => {
		// The car (#634) drops the pilot forty metres, then they walk off it.
		let pilot = createPilot({ x: 0, y: 40, z: 0 }, 0);
		for (let y = 40; y >= 0; y -= 0.5) pilot = ridePilot(pilot, STAND_STILL, y, STEP_MS, PILOT);
		expect(pilot.fallFrom).toBeUndefined();
		const step = stepPilot(pilot, { ...STAND_STILL, forward: 1 }, STEP_MS, PILOT, [street]);
		expect(step.fell ?? null).toBeNull();
	});

	it('the tram carries the pilot standing, mid-jump or not: never a fall', () => {
		// Its ride (onfoot/tram ridingPilot) is ridePilot on the car's floor: on its feet.
		const pilot = ridePilot(
			{ ...createPilot({ x: 0, y: 30, z: 0 }, 0), grounded: false, fallFrom: 30 },
			STAND_STILL,
			6,
			STEP_MS,
			PILOT
		);
		expect(pilot.grounded).toBe(true);
		expect(pilot.fallFrom).toBeUndefined();
	});

	it('stairs and ramps are never a fall, whatever their height', () => {
		// Twelve metres of stair down, 0.18 m risers on 0.28 m treads, then a long ramp.
		const flight: Box[] = [street];
		for (let i = 0; i < 67; i++) {
			const top = 12 - i * 0.18;
			flight.push(box({ x: i * 0.28 + 0.14, y: top / 2, z: 0 }, { x: 0.14, y: top / 2, z: 2 }));
		}
		for (const sprint of [false, true]) {
			let pilot = createPilot({ x: -1, y: 12, z: 0 }, Math.PI / 2);
			const floor = box({ x: -5, y: 6, z: 0 }, { x: 5, y: 6, z: 2 });
			const boxes = [...flight, floor];
			for (let i = 0; i < 400; i++) {
				const step = stepPilot(
					pilot,
					{ ...STAND_STILL, forward: 1, sprint },
					STEP_MS,
					PILOT,
					boxes
				);
				pilot = step.pilot;
				expect(step.fell ?? 0, `step ${i}`).toBeLessThan(PILOT.stepDown);
			}
			expect(pilot.position.y).toBeLessThan(0.5);
		}
		// A ramp (#793's sloped top, as the city's): twelve metres down over 45 m.
		const ramp: Box = {
			...box({ x: 22.5, y: 6, z: 0 }, { x: 22.5, y: 6, z: 2 }),
			slope: { axis: 'x', sign: 1, drop: 12 }
		};
		let pilot = createPilot({ x: 0.3, y: 11.9, z: 0 }, Math.PI / 2);
		const top = box({ x: -5, y: 6, z: 0 }, { x: 5, y: 6, z: 2 });
		for (let i = 0; i < 600; i++) {
			const step = stepPilot(pilot, { ...STAND_STILL, forward: 1 }, STEP_MS, PILOT, [
				street,
				top,
				ramp
			]);
			pilot = step.pilot;
			expect(step.fell ?? 0, `ramp step ${i}`).toBeLessThan(PILOT.stepDown);
		}
		expect(pilot.position.y).toBeLessThan(0.5);
	});

	it('`?falldeath=off` is its kill switch; anything else ships it', () => {
		expect(pickFallDeath('')).toBe(FALL_DEATH);
		expect(pickFallDeath('?falldeath=on')).toBe(FALL_DEATH);
		expect(pickFallDeath('?falldeath=off')).toBeNull();
		expect(fatalFall(40, null)).toBe(false);
		expect(fatalFall(null, FALL_DEATH)).toBe(false);
	});
});

// The run (core/run): a landing past three storeys is MIA on foot at the landing point.
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const tower = block(16);
const threeStoreys = block(12);
const ledge = block(4);
const world = (boxes: readonly Box[]) => ({ near: () => boxes });

function rules(fall: number | null, death = true, boxes: readonly Box[] = [street]): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 200, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
		},
		foot: { tuning: PILOT, world: world(boxes), code: onFootCode, fall },
		death: death ? DEATH : null
	};
}

/** The machine parked in Guardian far off, and the pilot stepped off a block `h` m high. */
let parked: Run | null = null;
function steppedOff(r: RunRules, h: number) {
	let first = true;
	const input: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		transform: () => {
			const t = first;
			first = false;
			return t;
		},
		exit: () => false,
		foot: () => STAND_STILL
	};
	if (!parked) {
		let run = createRun(r, 'deck');
		for (let n = 0; n < (8 * 1000) / STEP_MS; n++) run = stepRun(run, input, r).run;
		expect(run.mode).toMatchObject({ form: 'guardian', grounded: true });
		parked = run;
	}
	first = false;
	const pilot = offEdge(h);
	let run: Run = { ...parked, foot: pilot, footBefore: pilot };
	let fatal = false;
	for (let n = 0; n < 240 && !run.death.mia; n++) {
		const step = stepRun(run, input, r);
		if (step.foot?.fatal) fatal = true;
		if (step.foot?.fatal) expect(step.death?.mia).toBe(true);
		run = step.run;
	}
	return { run, fatal };
}

describe('fall damage in the run (#1127)', () => {
	it('a pilot who steps off a four-storey roof lands MIA, on foot, where they landed', () => {
		const { run, fatal } = steppedOff(rules(FALL_DEATH, true, [street, tower]), 16);
		expect(fatal).toBe(true);
		expect(run.death.mia).toMatchObject({ afoot: true, from: null });
		expect(run.death.mia!.at.y).toBeCloseTo(0, 3);
		expect(run.death.mia!.at.x).toBeGreaterThan(0);
	});

	it('one who drops off a three-storey roof walks on (#1174)', () => {
		const { run, fatal } = steppedOff(rules(FALL_DEATH, true, [street, threeStoreys]), 12);
		expect(fatal).toBe(false);
		expect(run.death.mia).toBeNull();
		expect(run.foot?.grounded).toBe(true);
	});

	it('one who drops off a one-storey ledge walks on', () => {
		const { run } = steppedOff(rules(FALL_DEATH, true, [street, ledge]), 4);
		expect(run.death.mia).toBeNull();
		expect(run.foot?.grounded).toBe(true);
	});

	it('nothing kills with `?falldeath=off` or `?death=off`', () => {
		expect(steppedOff(rules(null, true, [street, tower]), 16).run.death.mia).toBeNull();
		expect(steppedOff(rules(FALL_DEATH, false, [street, tower]), 16).run.death.mia).toBeNull();
	});
});

// A seeded sample of city 1's buildings (#472): every part's top, one side
// each; fall.sweep.test.ts steps off every side of every part of every one.
const city = macrossCity(1, { hull: false });
describe('stepping off the city’s roofs and ledges (#1127)', () => {
	const pick = (n: number) => (n * 2654435761) >>> 0;
	const ids = Array.from({ length: 10 }, (_, i) => pick(i + 1) % city.buildings.length);
	fallChecks({
		city,
		ids: [...new Set(ids)],
		parts: 'all',
		sides: (id, k) => [pick(id * 7 + k) % 4]
	});
});
