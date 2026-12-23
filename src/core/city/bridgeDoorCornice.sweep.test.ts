import { describe, expect, it } from 'vitest';
import { bridgeDoors } from './bridgeDoor';
import { capped, CORNICE } from './cornice';
import { cityLayout } from './simCity';

/**
 * #1732: a top-storey bridge door ran up into the roof cornice, the slab
 * burying its lintel and the head of the opening. Every door on a capped part
 * keeps its lintel under the cornice's band.
 */
describe('bridge doors under the cornice (#1732)', () => {
	it('keeps every lintel under its wall’s cornice, seeds 1 to 4', () => {
		const bad: string[] = [];
		for (let seed = 1; seed <= 4; seed++) {
			const layout = cityLayout('', seed);
			for (const d of bridgeDoors(layout)) {
				const p = layout.buildings[d.building]!.parts[d.part]!;
				if (!capped(p)) continue;
				if (d.top > p.y1 - CORNICE.depth + 1e-9)
					bad.push(
						`seed ${seed} building ${d.building} part ${d.part}: top ${d.top}, cornice from ${p.y1 - CORNICE.depth}`
					);
			}
		}
		expect(bad).toEqual([]);
	});

	it('still puts doors on the top storey', () => {
		const layout = cityLayout('', 1);
		const top = bridgeDoors(layout).filter((d) => {
			const p = layout.buildings[d.building]!.parts[d.part]!;
			return capped(p) && d.y0 + 4 >= p.y1 - 1e-9;
		});
		expect(top.length).toBeGreaterThan(0);
	});
});
