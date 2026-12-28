// The swing doors in a run's rules (#3366): what core/net wires up. What they
// do is core/earth's swingDoors.test.ts.
import { expect, it } from 'vitest';
import { rules, sim } from '../earth/flowers.checks';
import { city } from '../players/stepWorld.checks';

it('hang in every street door of the Earth town (#3366), and in none of Macross City', () => {
	// The pack's homes (#2912) have theirs open, off or gone: nothing to swing.
	const hung = sim.layout.buildings.filter((b) => !b.prefab).length;
	expect(hung).toBeGreaterThan(5);
	expect(rules.swingDoors?.at.length ?? 0).toBeGreaterThanOrEqual(hung);
	expect(new Set(rules.swingDoors!.at.map((d) => d.building)).size).toBe(hung);
	expect(city(false).swingDoors).toBeUndefined();
});
