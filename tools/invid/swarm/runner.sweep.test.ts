// The swarm runner (#3501) at every size it takes, and past the first death: ./runner.test.ts has the sample.
import { describe, expect, it } from 'vitest';
import { SIZES } from './cases';
import { make, runCase, type Fact } from './runner';

describe.each(['stand', 'ride'] as const)('%s', (scenario) => {
	it.each(SIZES)('has all %i Scouts to the end, and goes the same way twice', (scouts) => {
		const soldiers = scouts > 1 ? 1 : 0;
		const c = make({ scenario, town: 7, rng: 3, scouts, soldiers, seconds: 10 });
		const summary = runCase(c);
		expect(summary).toMatchObject({ end: 'horizon', ticks: 600, down: [] });
		expect(summary.started).toEqual({ scouts, soldiers });
		expect(summary.left).toEqual({ scouts, soldiers });
		expect(runCase(c)).toEqual(summary);
	});
});

describe('shot with the hand blaster, sixty times over', () => {
	const c = make({ scenario: 'stand', town: 5, rng: 1, scouts: 2 });
	const { x, z, yaw } = c.player;
	const ahead = { x: x + Math.sin(yaw) * 14, z: z + Math.cos(yaw) * 14 };
	const script = Array.from({ length: 260 }, (_, k) => ({
		...{ from: 1 + k * 20, ticks: 1, press: ['shoot'] as const }
	}));
	const first = { ...c.invid[0]!, ...ahead, heading: yaw };

	it('goes on with the rest once one is down, and counts it down once', () => {
		const dead: boolean[] = [];
		const both = { ...c, invid: [first, c.invid[1]!], script };
		const summary = runCase(both, (t) => dead.push(!t.invid[0]!.up));
		expect(summary).toMatchObject({ end: 'horizon', left: { scouts: 1, soldiers: 0 } });
		expect(summary.down.map((d) => d.id)).toEqual([1]);
		expect(dead.lastIndexOf(false)).toBeLessThan(dead.indexOf(true));
	});

	it('is over once the last is down, and it is still there to be told of', () => {
		const last: Fact[] = [];
		const summary = runCase({ ...c, scouts: 1, invid: [first], script }, (t) => {
			last[0] = t.invid[0]!;
		});
		expect(summary.end).toBe('cleared');
		expect(summary.ticks).toBeLessThan(c.horizon);
		expect(summary.down).toEqual([{ id: 1, ms: summary.ms }]);
		expect(last[0]).toMatchObject({ id: 1, up: false });
	});
});
