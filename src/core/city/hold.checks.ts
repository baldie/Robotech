// The hold's shared rig, and the cases that sweep every press and every wall
// (#472): hold.test.ts runs a sample of them in ci:fast, hold.sweep.test.ts
// every one, in `npm test`, `npm run ci` and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { FIGHTER_SHAPE } from '../collision/fighterShape';
import { defaultGrazeTuning } from '../collision/graze';
import { createArcadeModel } from '../flight/arcade';
import { defaultGravity } from '../flight/gravity';
import { defaultTuning } from '../flight/model';
import { CITY_FLOOR } from '../guardian/floor';
import { defaultBattloidTuning, defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import type { InputIntent } from '../input/intent';
import { defaultIntroTuning } from '../intro/launch';
import { defaultMissionTuning, lookRotation } from '../mission/sequencer';
import { ceilingBreach } from '../arrival/ceiling';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import type { Vec3 } from '../math';
import { cityProxies, createCityGraze } from './biome';
import { CITY, cityLayout, WINDOW_DEPTH } from './layout';

/**
 * The hold is a sealed box (#295): the street, the ceiling and the four walls
 * hold every form at top speed, at any angle, through the arrival too.
 */
export const layout = cityLayout(7);
export const proxies = cityProxies(layout);
export const graze = createCityGraze(layout, defaultGrazeTuning);
export const breach = ceilingBreach(layout);

export function cityRules(over: Partial<RunRules> = {}): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: graze, open: graze },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		// The fighter in the shape it flies in (#721).
		fighterShape: FIGHTER_SHAPE,
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: { ...defaultIntroTuning },
		gravity: { ...defaultGravity },
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: proxies,
			step: stepGuardian,
			floor: CITY_FLOOR
		},
		...over
	};
}

export const pose = (position: Vec3, nose: Vec3) => ({ position, orientation: lookRotation(nose) });

/** A pilot holding `intent`, pressing transform on the steps listed. */
export function pilot(
	intent: InputIntent | ((step: number) => InputIntent),
	presses: number[] = []
): RunInput {
	let step = 0;
	return {
		launch: () => false,
		intent: () => (typeof intent === 'function' ? intent(step) : intent),
		transform: () => presses.includes(step++)
	};
}

export const { x0, x1, z0, z1, ceiling, girderDepth } = CITY;
export const roof = ceiling - girderDepth;
const end = x1 - WINDOW_DEPTH;

/** Steps the run, failing on the first step that leaves the hold. */
export function within(run: Run, input: RunInput, r: RunRules, n: number): Run {
	for (let i = 0; i < n; i++) {
		run = stepRun(run, input, r).run;
		if (run.arrival && run.arrival.phase === 'descent') continue;
		// Plain checks, failing on the first breach: six expects a step were a
		// large part of this file's time (#472).
		const p = run.craft.position;
		const out = !(p.y > 0)
			? 'under the street'
			: !(p.y < roof)
				? 'above the ceiling'
				: !(p.x > x0)
					? 'through the far wall'
					: !(p.x < end)
						? 'through the window wall'
						: !(p.z > z0 && p.z < z1)
							? 'through a side wall'
							: null;
		if (out)
			expect.fail(`${out}, step ${i}: ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`);
	}
	return run;
}

export const boost = (pitch: number): InputIntent => ({
	pitch,
	yaw: 0,
	roll: 0,
	throttle: 1,
	boost: true
});
export const start = (r: RunRules) => createRun(r, 'title');
export const boulevard = layout.streets.find((s) => s.median > 0)!.at;

export const battloid = (over: Partial<RunRules> = {}) =>
	cityRules({
		guardian: {
			tuning: { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } },
			ground: proxies,
			step: stepGuardian,
			floor: CITY_FLOOR
		},
		...over
	});
/** Holding `intent`, holding the transform (E, #315) on the steps listed. */
export const standing = (
	intent: InputIntent,
	stands: number[],
	presses: number[] = []
): RunInput => {
	let step = 0;
	let standStep = 0;
	return {
		launch: () => false,
		intent: () => intent,
		transform: () => presses.includes(step++),
		hold: () => stands.includes(standStep++)
	};
};

/** Every wall a Guardian can dash into. */
export const WALLS = [
	['far wall', { x: -1, y: 0, z: 0 }],
	['window wall', { x: 1, y: 0, z: 0 }],
	['side wall', { x: 0, y: 0, z: 1 }],
	['other side wall', { x: 0, y: 0, z: -1 }]
] as const;
type Wall = (typeof WALLS)[number];

/** A Guardian transformed in a full-boost dive at each step of `presses` lands on the street. */
export function guardianPresses(presses: readonly number[]) {
	it('holds a Guardian transformed in a full-boost dive, whenever the press: it lands on the street', () => {
		const r = cityRules({
			intro: null,
			spawn: pose({ x: -900, y: 300, z: boulevard }, { x: 0.15, y: -1, z: 0 })
		});
		// Falling about 5 m a step: presses a step apart land the feet at every phase of one.
		for (const press of presses) {
			const run = within(start(r), pilot(boost(0), [press]), r, 60 * 3);
			expect(run.mode?.grounded, `press at step ${press}`).toBe(true);
			expect(run.craft.position.y).toBeCloseTo(defaultGuardianTuning.footHeight, 3);
		}
	});
}

/** A Guardian hovering at a dash into each of `walls` stays in the hold. */
export function guardianDashes(walls: readonly Wall[]) {
	for (const [name, nose] of walls)
		it(`holds a Guardian hovering at a dash into the ${name}`, () => {
			const r = cityRules({ intro: null, spawn: pose({ x: 0, y: roof - 40, z: 0 }, nose) });
			within(start(r), pilot(boost(0), [0]), r, 60 * 40);
		});
}

/** A fighter standing up into Battloid out of a dive at each step of `presses` lands on the street. */
export function battloidPresses(presses: readonly number[]) {
	it('stands up out of a full-boost dive, whenever the press: it lands on the street in Battloid', () => {
		const r = battloid({
			intro: null,
			spawn: pose({ x: -900, y: 300, z: boulevard }, { x: 0.15, y: -1, z: 0 })
		});
		for (const press of presses) {
			const run = within(start(r), standing(boost(0), [press]), r, 60 * 4);
			expect(run.mode, `press at step ${press}`).toMatchObject({
				form: 'battloid',
				grounded: true
			});
			expect(run.craft.position.y).toBeCloseTo(defaultBattloidTuning.footHeight, 3);
		}
	});
}

/** A Battloid hovering at a dash into each of `walls` stays in the hold. */
export function battloidDashes(walls: readonly Wall[]) {
	for (const [name, nose] of walls)
		it(`holds a Battloid hovering at a dash into the ${name}`, () => {
			const r = battloid({ intro: null, spawn: pose({ x: 0, y: roof - 40, z: 0 }, nose) });
			within(start(r), standing(boost(0), [0]), r, 60 * 40);
		});
}

/** `from` up to `to`, `by` apart. */
export const steps = (from: number, to: number, by = 1) =>
	Array.from({ length: Math.ceil((to - from) / by) }, (_, i) => from + i * by);
