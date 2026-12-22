import { describe, expect, it } from 'vitest';
import { cityLayout } from '../city/simCity';
import { CONSOLE, consoleBox, consoleGap, CONSOLE_ITEM } from '../city/storeConsole';
import { itemSize } from '../city/kits';
import { storeConsoles } from './console';
import { checkConsoles, consoleCity } from './console.checks';
import { depotsOf } from './depots';

// A sample of seeds (#472): console.sweep.test runs every one.
describe('a store console in every depot and every bunker (#2176)', () => {
	for (const seed of [2, 3, 5])
		it(`city ${seed}: solid, in the open, passed by without its store and walked up to`, () =>
			checkConsoles(consoleCity(seed)));

	it('is the size the kit baked', () => {
		const [w, h, d] = itemSize(CONSOLE_ITEM);
		expect(CONSOLE.half * 2).toBeCloseTo(w, 2);
		expect(CONSOLE.height).toBeCloseTo(h, 2);
		expect(CONSOLE.front + CONSOLE.back).toBeCloseTo(d, 2);
	});

	it('measures from its sides, whichever way it faces', () => {
		for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
			const c = { x: 10, y: 0, z: -4, yaw };
			const at = (across: number, out: number) =>
				consoleGap(
					c,
					c.x + Math.cos(yaw) * across + Math.sin(yaw) * out,
					c.z - Math.sin(yaw) * across + Math.cos(yaw) * out
				);
			expect(at(0, 0)).toBe(0);
			expect(at(0, CONSOLE.front + 1)).toBeCloseTo(1, 6);
			expect(at(CONSOLE.half + 2, 0)).toBeCloseTo(2, 6);
			expect(at(0, -CONSOLE.back - 1)).toBeCloseTo(1, 6);
			// Its box is the same shape: its front's middle on the box's face.
			const b = consoleBox(c);
			const depth = Math.abs(Math.sin(yaw)) > 0.5 ? b.half.x : b.half.z;
			const front = (b.center.x - c.x) * Math.sin(yaw) + (b.center.z - c.z) * Math.cos(yaw) + depth;
			expect(front).toBeCloseTo(CONSOLE.front, 6);
		}
	});

	it("keeps a shed's store at its rack (`?depot=shed`)", () => {
		const layout = cityLayout('?depot=shed', 5);
		const racks = depotsOf(layout).map((d) => d.rack);
		expect(racks.length).toBeGreaterThan(0);
		expect(storeConsoles(layout).map(({ at }) => ({ x: at.x, y: at.y, z: at.z }))).toEqual(racks);
	});
});
