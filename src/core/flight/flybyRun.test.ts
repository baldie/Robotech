import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box, type Box } from '../collision/proxy';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { boxOccluders } from '../world/occlusion';
import { createArcadeModel } from './arcade';
import { FLYBY } from './flyby';
import { defaultTuning } from './model';

/**
 * The fly-by in the run (#1382): decided in stepRun on the fixed tick, from
 * the craft and the run's building boxes, and said once per pass as
 * `step.flyby`. A turn or a roll says nothing.
 */
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
/** A block whose near wall is 8 m off the spawn's line (x 8), from z 400 to 520, 300 m tall. */
const block = box({ x: 13, y: 150, z: 460 }, { x: 5, y: 150, z: 60 });

function rules(buildings: readonly Box[]): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		spawn: { position: { x: 0, y: 100, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
		guardian: { tuning: { ...defaultGuardianTuning }, ground: [street], step: stepGuardian },
		occluders: boxOccluders([street, ...buildings])
	};
}

function pilot(intent: {
	roll?: number;
	yaw?: number;
	throttle?: number;
	boost?: boolean;
}): RunInput {
	return {
		launch: () => false,
		intent: () => ({
			pitch: 0,
			yaw: intent.yaw ?? 0,
			roll: intent.roll ?? 0,
			throttle: intent.throttle ?? 0.5,
			boost: !!intent.boost
		})
	};
}

/** Steps `seconds` of the run; every fly-by it said, and the run at the end. */
function play(r: RunRules, input: RunInput, seconds: number) {
	let run: Run = createRun(r, 'deck');
	const flybys: NonNullable<RunStep['flyby']>[] = [];
	for (let i = 0; i < seconds * 60; i++) {
		const step = stepRun(run, input, r);
		run = step.run;
		if (step.flyby) flybys.push(step.flyby);
	}
	return { flybys, run };
}

describe('the fly-by in the run (#1382)', () => {
	it('a fast pass past a building is one flyby event', () => {
		const { flybys, run } = play(rules([block]), pilot({ boost: true }), 4);
		expect(run.craft.position.z).toBeGreaterThan(700);
		expect(flybys).toHaveLength(1);
		expect(flybys[0]!.speed).toBeGreaterThanOrEqual(FLYBY.minSpeed);
		expect(flybys[0]!.wall.x).toBeCloseTo(8);
	});

	it('a slow pass past the same building is none', () => {
		const { flybys, run } = play(rules([block]), pilot({ throttle: 0 }), 16);
		expect(run.craft.position.z).toBeGreaterThan(600);
		expect(flybys).toEqual([]);
	});

	it('a turn or a roll, however hard, says nothing', () => {
		for (const intent of [
			{ roll: 1, boost: true },
			{ roll: -1, boost: true },
			{ yaw: 1, boost: true },
			{ yaw: -1, roll: 1, throttle: 1 }
		]) {
			const { flybys, run } = play(rules([]), pilot(intent), 4);
			expect(run.roll !== 0 || run.yaw !== 0).toBe(true);
			expect(flybys).toEqual([]);
		}
	});

	it('leaves a run with no buildings near untouched', () => {
		const { run } = play(rules([]), pilot({ boost: true }), 1);
		expect(run.flyby).toBeUndefined();
	});
});
