// The slower cases of glass.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { Panes } from './glass';
import { cityLayout } from './layout';
import { overTheRoof } from './glass.checks';

describe('the panes under a sloped roof (#437)', () => {
	it('never poke above a wedge’s outline, over many cities', () => {
		const offenders: string[] = [];
		let wedges = 0;
		for (let seed = 0; seed < 12; seed++) {
			const city = cityLayout(seed);
			// The roofs' test, not the doors' (#732, glassDoors.checks): no doors, so no ground floors planned.
			const panes = new Panes(city, () => []);
			city.buildings.forEach((b, bi) =>
				b.parts.forEach((p, pi) => {
					if (p.shape !== 'wedge' || !p.slope) return;
					if (p.facade === 'plain' && !p.shops) return;
					wedges++;
					for (const o of overTheRoof(panes, bi, pi, p)) offenders.push(`seed ${seed} ${o}`);
				})
			);
		}
		expect(wedges).toBeGreaterThan(10);
		expect(offenders.slice(0, 10)).toEqual([]);
	});
});
