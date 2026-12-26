import { describe, expect, it } from 'vitest';
import { stepGuardian } from './guardian/guardian';
import { gunAim } from './guardian/view';
import { handingOver } from './intro/launch';
import { buildPath } from './mission/path';
import { intruderRoute } from './mission/sequencer';
import { buildSpaceRules, spaceRulesData } from './net/rules';
import * as onFoot from './onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from './run';
import { SPAWN_POSITION } from './sdf1';

// What the Fighter alone feels runs down in Guardian and Battloid too (#3206):
// the launch's speed handover (#2457) and the intruder's wake (#267).

const code = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const space = (search = '') => buildSpaceRules(spaceRulesData(search), code);

/** Hands at `throttle`; `transform` and `battloid` press on the first step only. */
function hands(press: 'transform' | 'battloid' | null = null, throttle = 0): RunInput {
	let first = true;
	const once = (key: 'transform' | 'battloid') => () => {
		if (press !== key || !first) return false;
		first = false;
		return true;
	};
	return {
		launch: () => true,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle, boost: false }),
		transform: once('transform'),
		battloid: once('battloid')
	};
}

function play(run: Run, input: RunInput, n: number, r: RunRules, each?: (run: Run) => void): Run {
	for (let i = 0; i < n; i++) {
		run = stepRun(run, input, r).run;
		each?.(run);
	}
	return run;
}

describe('transforming in space runs the launch handover out (#3206)', () => {
	for (const press of ['transform', 'battloid'] as const)
		it(`is over after ten seconds out of Fighter (${press}), so it cannot surge on the way back`, () => {
			const r = space();
			let run = createRun(r, 'deck');
			for (let i = 0; i < 3600 && run.intro?.phase !== 'flight'; i++)
				run = play(run, hands(), 1, r);
			expect(run.intro?.phase).toBe('flight');
			run = play(run, hands(), 30, r);
			expect(handingOver(run.intro, r.intro)).toBe(true);
			run = play(run, hands(press), 600, r);
			expect(run.mode?.form).toBe(press === 'transform' ? 'guardian' : 'battloid');
			expect(handingOver(run.intro, r.intro)).toBe(false);
			if (press === 'battloid') return;
			let peak = 0;
			run = play(run, hands('transform'), 300, r, (at) => {
				if (at.mode?.form === 'fighter') peak = Math.max(peak, at.craft.speed);
			});
			expect(run.mode?.form).toBe('fighter');
			expect(peak).toBeLessThan(80);
		});
});

describe("the intruder's wake is the Fighter's alone (#3206)", () => {
	const r = space('?intro=0');
	const path = buildPath(
		intruderRoute({ position: SPAWN_POSITION, orientation: { x: 0, y: 0, z: 0, w: 1 } })
	);
	/** In the chase, 80 m behind the intruder and `x` m off its tail's line. */
	const at = (run: Run, x: number): Run => {
		const position = { x, y: 3000, z: -80 };
		return {
			...run,
			craft: { ...run.craft, position },
			craftBefore: { ...run.craft, position },
			mission: {
				...run.mission,
				phase: 'chase',
				path,
				travelled: 0,
				intruder: {
					position: { x: 0, y: 3000, z: 0 },
					orientation: { x: 0, y: 0, z: 0, w: 1 },
					visible: true
				}
			}
		};
	};
	const hold = (run: Run, input: RunInput, n: number, x: number): Run => {
		for (let i = 0; i < n; i++) run = stepRun(at(run, x), input, r).run;
		return run;
	};
	const riding = () => hold(createRun(r, 'deck'), hands(), 45, 0);

	for (const press of ['transform', 'battloid'] as const) {
		it(`fades out of the cone after a ${press} press`, () => {
			const before = riding();
			expect(before.wake).toBeGreaterThan(0.5);
			const after = hold(before, hands(press), 60, 300);
			expect(after.mode?.form).not.toBe('fighter');
			expect(after.wake).toBe(0);
		});

		it(`fades in the cone too, and none builds, after a ${press} press`, () => {
			const after = hold(riding(), hands(press), 60, 0);
			expect(after.mode?.form).not.toBe('fighter');
			expect(after.wake).toBe(0);
		});
	}
});
