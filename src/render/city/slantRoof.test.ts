import { describe, expect, it } from 'vitest';
import { interiorFor } from '../../core/city/interior';
import { withHollowSlantRoofs } from '../../core/city/layout';
import { macrossCity } from '../../core/city/levels';
import { clipUnder } from './interior';
import { slantRoofChecks, slantRoofFaults, wedgesOf } from './slantRoof.checks';

describe('slanted roofs, built honestly (#714)', () => {
	// Every third wedge of two cities; every wedge of more cities is in
	// slantRoof.sweep.test.ts, which `npm run ci` and CI run (#472).
	slantRoofChecks([5, 29], 3);

	it('leaves the old shortcut behind `?slantroof=old`: a flat top floor, nothing over it', () => {
		const layout = withHollowSlantRoofs(macrossCity(5));
		const id = wedgesOf(layout)[0]!;
		const top = interiorFor(layout, id).floors.at(-1)!;
		expect(top.vault).toBeUndefined();
		expect(top.perimeter.every((w) => w.top === undefined)).toBe(true);
		// ...which the checks catch: no ceiling under the roof, and the glass open over the old one.
		const faults = slantRoofFaults(layout, id, true).join('\n');
		expect(faults).toContain('no vault');
		expect(faults).toContain('no ceiling over');
		expect(faults).toMatch(/is open at/);
		expect(slantRoofFaults(macrossCity(5), id)).toEqual([]);
	});

	it('changes nothing but the top floor: the floors under it are as they were', () => {
		const honest = macrossCity(5);
		const old = withHollowSlantRoofs(honest);
		for (const id of wedgesOf(honest).slice(0, 6)) {
			const a = interiorFor(honest, id).floors,
				b = interiorFor(old, id).floors;
			expect(a.length).toBe(b.length);
			expect(a.slice(0, -1)).toEqual(b.slice(0, -1));
			const [ta, tb] = [a.at(-1)!, b.at(-1)!];
			expect(ta.walls).toEqual(tb.walls);
			expect(ta.ceiling).toBe(tb.ceiling);
			expect(ta.vault!.low).toBeGreaterThanOrEqual(ta.ceiling);
		}
	});

	it('cuts a rectangle on a wall off along a slanted line', () => {
		const r = { u0: 0, u1: 2, y0: 0, y1: 2 };
		// Over it all: the rectangle whole.
		expect(clipUnder(r, () => 5)).toEqual([
			[0, 0],
			[2, 0],
			[2, 2],
			[0, 2]
		]);
		// Under it all: nothing.
		expect(clipUnder(r, () => -1)).toEqual([]);
		// Across it, rising: a trapezoid then a pentagon.
		expect(clipUnder(r, (u) => 1 + u * 0.25)).toEqual([
			[0, 0],
			[2, 0],
			[2, 1.5],
			[0, 1]
		]);
		const five = clipUnder(r, (u) => 1 + u);
		expect(five).toHaveLength(5);
		expect(five).toContainEqual([1, 2]);
	});
});
