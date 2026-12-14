import { describe, expect, it } from 'vitest';
import { cityLayout } from '../city/layout';
import { breachCases, dioramaFaults } from './diorama.checks';
import { DIORAMA, breachOpening, diorama, insideDiorama } from './diorama';
import { wallBreach } from './wall';

describe('the space diorama behind every breach (#1398)', () => {
	// A seeded sample; diorama.sweep.test.ts runs every city and raid seed in range.
	const cases = [
		[7, 1],
		[3, 5],
		[11, 9]
	].flatMap(([city, raid]) => breachCases(city!, raid!));

	it('reaches every breach: the doors and each raid wave’s hole', () => {
		expect(cases.filter((c) => c.framed)).toHaveLength(3);
		expect(cases.filter((c) => !c.framed).length).toBeGreaterThanOrEqual(9);
	});

	it.each(cases.map((c) => [c.label, c] as const))(
		'%s: a box the full depth behind it, every craft inside it to the wall',
		(_, c) => {
			expect(dioramaFaults(c)).toEqual([]);
		}
	);

	it('opens on the doorway inside the doors’ frame, and on a raid’s whole hole', () => {
		const doors = wallBreach(cityLayout(7));
		expect(breachOpening(doors, true)).toEqual({ u: 36, v: 18 });
		expect(breachOpening(doors, false)).toEqual({ u: 40, v: 22 });
	});

	it('stands behind the wall, never in the hold', () => {
		const doors = wallBreach(cityLayout(7));
		const d = diorama(doors, true);
		const at = (back: number) => ({
			x: doors.hole.x - doors.heading.x * back,
			y: doors.hole.y,
			z: doors.hole.z - doors.heading.z * back
		});
		expect(insideDiorama(d, at(DIORAMA.depth / 2))).toBe(true);
		expect(insideDiorama(d, at(DIORAMA.depth + 1))).toBe(false);
		// Past its far end, or off to its side, a craft would come through its face.
		expect(insideDiorama(d, { ...at(50), z: doors.hole.z + d.u + 1 })).toBe(false);
	});
});
