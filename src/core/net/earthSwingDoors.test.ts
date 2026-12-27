// The swing doors in a run's rules (#3366): what core/net wires up. What they
// do is core/earth's swingDoors.test.ts.
import { expect, it } from 'vitest';
import { rules, sim } from '../earth/flowers.checks';
import { city } from '../players/stepWorld.checks';

it('hang in every street door of the Earth town (#3366), and in none of Macross City', () => {
	expect(rules.swingDoors?.at.length ?? 0).toBeGreaterThanOrEqual(sim.layout.buildings.length);
	expect(new Set(rules.swingDoors!.at.map((d) => d.building)).size).toBe(
		sim.layout.buildings.length
	);
	expect(city(false).swingDoors).toBeUndefined();
});
