// The dare (#4366): in wave two a Cyclone gets in, takes three canisters, and sometimes gets out.
import { expect, it } from 'vitest';
import { raid, type Raid } from './hiveRaid.checks';

const done: Raid[] = [];
for (const seed of [1, 4, 5])
	it(`rides in and is out again or dead within the minute and a half, town ${seed}`, () => {
		for (const [top, slow] of [
			[24, 10],
			[34, 18],
			[44, 26],
			[30, 14],
			[38, 22]
		] as const) {
			const one = raid(seed, top, slow);
			if (one.out) expect(one.cans).toBeCloseTo(3);
			done.push(one);
		}
	});

it('lets some of them get home with three, and not all', () => {
	expect(done).toHaveLength(15);
	const home = done.filter((r) => r.out).length;
	expect(home).toBeGreaterThan(1);
	expect(home).toBeLessThan(14);
});
