/**
 * Flipping a car in the run (#704): facing a parked car, a Battloid's one
 * context button reads Flip car; the press braces it down beside the car,
 * the car goes over onto its side, and it ends kneeling behind it, sheltered.
 * Moving mid-flip cancels it, and the car drops back onto its wheels.
 */
import { describe, expect, it } from 'vitest';
import type { Placement } from '../city/dressing';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { STEP_MS } from '../loop';
import { defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import {
	coverNow,
	createRun,
	quarryOf,
	runInCover,
	runShelters,
	stepRun,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { defaultFlipTuning, flipAngle, flipMs } from './flipCar';
import { defaultGuardianTuning, stepGuardian } from './guardian';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

function rules(cars: readonly Placement[]): RunRules {
	return {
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
		foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
		cars: { placements: cars, tuning: defaultFlipTuning }
	};
}

/** G on the `g` steps, the stick forward on the `walk` steps, Battloid's hold on step 0. */
function player(script: { g?: number[]; walk?: number[]; stand?: boolean }) {
	let step = -1;
	let held = 0;
	return {
		launch: () => false,
		intent: () => {
			step++;
			const pitch = script.walk?.includes(step) ? -1 : 0;
			return { pitch, yaw: 0, roll: 0, throttle: 0.5, boost: false };
		},
		transform: () => false,
		hold: () => !!script.stand && held++ === 0,
		exit: () => script.g?.includes(step) ?? false,
		fire: () => false,
		foot: () => onFootCode.STAND_STILL
	} satisfies RunInput;
}

const go = (run: Run, input: RunInput, n: number, r: RunRules) => {
	let exited = 0;
	for (let i = 0; i < n; i++) {
		const s = stepRun(run, input, r);
		run = s.run;
		if (s.foot?.exited) exited++;
	}
	return { run, exited };
};

/** A Battloid stood on the street, and a coupe parked across its path 7 m ahead of its nose. */
function stood() {
	const bare = rules([]);
	const up = go(createRun(bare, 'deck'), player({ stand: true }), 60 * 8, bare).run;
	expect(up.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	const p = up.craft.position;
	const car: Placement = {
		item: 'car4/coupe',
		x: p.x,
		y: 0,
		z: p.z + 7,
		yaw: Math.PI / 2,
		scale: 1,
		prop: -1
	};
	return { run: up, r: rules([car]), car };
}

const steps = (ms: number) => Math.ceil(ms / STEP_MS);

describe('a Battloid flips a car for cover (#704)', () => {
	it('facing a car, Use reads Flip car, not Get out', () => {
		const { run, r } = stood();
		expect(coverNow(run, r)).toBe('flip');
		expect(coverNow(run, rules([]))).toBeNull();
	});

	it('the press flips it over, and it ends on its knee behind it, sheltered', () => {
		const { run, r } = stood();
		const t = defaultFlipTuning;
		const out = go(run, player({ g: [0] }), steps(flipMs(t)) + 30, r);
		expect(out.exited).toBe(0);
		const after = out.run;
		expect(after.flips).toHaveLength(1);
		expect(after.flips![0]).toMatchObject({ car: 0, side: -1 });
		expect(after.flipping).toBeNull();
		expect(flipAngle(after.flips![0]!, after.clock, t)).toBeCloseTo(Math.PI / 2, 6);
		expect(after.mode?.cover).toBe(true);
		expect(runInCover(after)).toBe(true);
		expect(runShelters(after, r)).toHaveLength(1);
		expect(quarryOf(after).behind).toBeUndefined();
		expect(quarryOf(after, undefined, runShelters(after, r)).behind).toHaveLength(1);
		// Use stands it up; the car stays on its side, and facing it, Use takes cover there again.
		const up = go(after, player({ g: [0] }), 40, r).run;
		expect(up.mode?.cover).toBe(false);
		expect(up.flips).toHaveLength(1);
		expect(runShelters(up, r)).toEqual([]);
		expect(coverNow(up, r)).toBe('cover');
	});

	it('moving before it tips cancels it: the car drops back onto its wheels', () => {
		const { run, r } = stood();
		const t = defaultFlipTuning;
		const brace = steps(t.braceMs + t.liftMs / 3);
		const mid = go(run, player({ g: [0] }), brace, r).run;
		expect(mid.flipping).toBe(0);
		const moved = go(mid, player({ walk: [0, 1, 2] }), 3, r).run;
		expect(moved.mode?.cover).toBe(false);
		expect(moved.flipping).toBeNull();
		const settled = go(moved, player({}), steps(t.backMs) + 2, r).run;
		expect(settled.flips ?? []).toEqual([]);
	});

	it('with no cars in the rules (?flipcar=off), G gets out as before', () => {
		const { run } = stood();
		const off = rules([]);
		expect(coverNow(run, { ...off, cars: null })).toBeNull();
		expect(go(run, player({ g: [0] }), 30, { ...off, cars: null }).exited).toBe(1);
	});
});
