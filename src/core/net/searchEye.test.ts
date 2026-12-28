// The searching eye in a run's rules and its start (#3237): what core/net wires
// up. How it looks and sees is core/earth/peek's tests.
import { describe, expect, it } from 'vitest';
import { eastSide, HOUSE, peeker, sim, world } from '../earth/peek.checks';
import { pickShotPeek, scoutPeeking } from '../earth/peekPose';
import { dataOf } from '../earth/scout.checks';
import { STEP_MS } from '../loop';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/stepWorld.checks';
import { stepRun } from '../run';
import { buildCityRules } from './cityRules';
import { isRunStart, startRun, type RunStart } from './start';

const rulesFor = (more = '') => buildCityRules(dataOf(5, more), code, { sim });
const from = (...stages: RunStart['stages']): RunStart => ({ from: 'deck', speed: 0, stages });
const peek = { kind: 'peek', house: HOUSE, side: 1 } as const;

describe('the searching eye in a run (#3237)', () => {
	it('is the Scouts’ always, bar the debug kill switch', () => {
		const [on, off] = [rulesFor(), rulesFor('&searchingeye=off')];
		expect([on, off].map((r) => !!r.scouts?.world.peek)).toEqual([true, false]);
		expect(on.scouts!.world.peek!.inside(HOUSE).id).toBe(HOUSE);
	});

	it('starts a run with a Scout peeking in, for a capture', () => {
		expect(pickShotPeek(`?shotpeek=${HOUSE}:1`)).toEqual(peek);
		expect(['', '?shotpeek=x', '?shotpeek=3:4'].map(pickShotPeek)).toEqual([null, null, null]);
		expect(isRunStart(JSON.parse(JSON.stringify(from(peek))))).toBe(true);
		const rules = rulesFor();
		let run = startRun(rules, from(peek));
		// The pilot is a street away, so it goes on looking.
		run = placePilot(run, rules, { x: 180, y: 0, z: 100 }, 0);
		for (let t = 0; t < 1000 / STEP_MS; t++) run = stepRun(run, hands(), rules).run;
		expect(run.scouts?.map((s) => s.mind.peek)).toEqual([HOUSE]);
		// No such house: the run starts as ever.
		const nowhere = startRun(rules, from({ ...peek, house: 999 }));
		expect(nowhere.scouts).toEqual(startRun(rules, from()).scouts);
	});

	it('finds the pilot stood at its window, and passes over one between two', () => {
		const rules = rulesFor();
		const { lot } = sim.layout.buildings[HOUSE]!;
		const play = (z: number) => {
			const spot = { x: lot.x1 - 0.8, y: 0.3, z };
			let run = placePilot(startRun(rules, from(peek)), rules, spot, 0);
			let peeked = 0;
			for (let t = 0; t < 4000 / STEP_MS; t++) {
				const step = stepRun(run, hands(), rules);
				if (step.scouts?.spotted) return peeked ? 'found' : 'seen before it looked';
				run = step.run;
				if (run.scouts![0]!.mind.peek !== undefined) peeked++;
			}
			return peeked > 60 ? 'passed over' : 'never looked for';
		};
		const { windowAt, besideWindow } = eastSide(world.peek!.inside(HOUSE));
		const pane = windowAt(peeker().position.z);
		expect([play(pane), play(besideWindow(pane))]).toEqual(['found', 'passed over']);
	});

	it('lets one eye at a time into a house, so the one light drawn is every one there is', () => {
		const rules = rulesFor();
		const { world } = rules.scouts!;
		const both = [0, 1].map((side) => ({ ...scoutPeeking(world, HOUSE, side)!, id: side + 1 }));
		let run = placePilot(startRun(rules, from()), rules, { x: 180, y: 0, z: 100 }, 0);
		run = { ...run, scouts: both };
		const most = { together: 0, any: 0 };
		for (let t = 0; t < 3000 / STEP_MS; t++) {
			run = stepRun(run, hands(), rules).run;
			const n = run.scouts!.filter((s) => s.mind.peek === HOUSE).length;
			most.together = Math.max(most.together, n);
			most.any += n;
		}
		expect(most.together).toBe(1);
		expect(most.any).toBeGreaterThan(100);
	});
});
