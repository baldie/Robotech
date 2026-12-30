// A Royal Command Battloid staged for a capture (#3432), and the rules that bring one: plain data, as the page sends it.
import { describe, expect, it } from 'vitest';
import { pickShotRoyal } from '../earth/royalPose';
import { apart, dataOf, townOf } from '../earth/scout.checks';
import { pickBigger } from '../earth/soldier';
import { code, hands } from '../players/stepWorld.checks';
import { stepRun } from '../run';
import { buildCityRules } from './cityRules';
import { isRunStart, startRun, type RunStart } from './start';

const OPEN = '&saddlegun=off';
const { sim } = townOf(5, OPEN);
const from = (stage: unknown) => ({ from: 'deck', speed: 0, stages: [stage] }) as RunStart;
const rulesFor = (words: string) => buildCityRules(dataOf(5, `${OPEN}${words}`), code, { sim });

describe('`?shotroyal=N`, for a capture (#3432)', () => {
	it('is so many metres off, waiting or roused, and nothing else', () => {
		expect(pickShotRoyal('?shotroyal=24')).toEqual({ kind: 'royal', off: 24, roused: false });
		expect(pickShotRoyal('?shotroyal=24:roused')).toEqual({ kind: 'royal', off: 24, roused: true });
		expect(
			['', '?shotroyal=x', '?shotroyal=2', '?shotroyal=500', '?shotroyal=24:x'].map(pickShotRoyal)
		).toEqual([null, null, null, null, null]);
		expect(isRunStart(from({ kind: 'royal', off: 24, roused: false }))).toBe(true);
		expect(isRunStart(from({ kind: 'royal', off: 'far', roused: false }))).toBe(false);
		expect(isRunStart(from({ kind: 'royal', off: 24 }))).toBe(false);
	});

	it.each([false, true])(
		'has it that far up the street with Scouts under it (roused: %s)',
		(roused) => {
			const rules = rulesFor('&bigger=waves');
			let run = startRun(rules, from({ kind: 'royal', off: 24, roused }));
			const one = run.scouts?.find((s) => s.kind === 'royalCommand');
			expect(one).toBeDefined();
			expect(apart(one!.position, run.foot!.position)).toBeCloseTo(24, 0);
			let fired = false;
			for (let t = 0; t < 60 * 6 && !run.death.mia; t++) {
				const step = stepRun(run, hands(), rules);
				fired ||= !!step.scouts?.launches || !!step.scouts?.fired;
				run = step.run;
			}
			expect(fired).toBe(roused);
		}
	);
});

it('the town’s rules bring it by default, and leave it out with ?bigger=off (#3432, #3745)', () => {
	expect(['', '?bigger=pink', '?bigger=x', '?bigger=off'].map(pickBigger)).toEqual([
		'waves',
		'pink',
		'waves',
		'off'
	]);
	expect(rulesFor('').scouts!.royals).toBeDefined();
	expect(rulesFor('&bigger=waves').scouts!.royals).toBeDefined();
	expect(rulesFor('&bigger=pink').scouts!.royals).toBeDefined();
	expect(rulesFor('&bigger=off').scouts!.royals).toBeUndefined();
});
