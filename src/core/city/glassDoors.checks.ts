// No door behind a broken pane (#732), shared by two test files (#472):
//
//   glass.test.ts             a sample of buildings from one city, in
//                             `npm run ci:fast`, so the edit loop stays fast;
//   glassDoors.sweep.test.ts  every building of several cities, the exhaustive
//                             sweep, in `npm test`, `npm run ci` and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { Panes, type Pane } from './glass';
import { streetDoorsOf, type StreetDoor } from './interior';
import type { CityLayout } from './layout';

/** Does a pane's glass overlap a door's opening, on the same wall? */
export function paneOverDoor(pane: Pane, d: StreetDoor): boolean {
	// Facing the same way, on the same plane.
	if (pane.out[0] * d.out[0] + pane.out[1] * d.out[1] < 0.99) return false;
	if (Math.abs((d.a[0] - pane.x) * pane.out[0] + (d.a[1] - pane.z) * pane.out[1]) > 0.1)
		return false;
	const m = (p: readonly [number, number]) =>
		(p[0] - pane.x) * pane.along[0] + (p[1] - pane.z) * pane.along[1];
	const lo = Math.min(m(d.a), m(d.b)),
		hi = Math.max(m(d.a), m(d.b));
	const eps = 1e-3;
	return (
		lo < pane.width / 2 - eps &&
		hi > -pane.width / 2 + eps &&
		d.y0 < pane.y + pane.height / 2 - eps &&
		d.y1 > pane.y - pane.height / 2 + eps
	);
}

export interface GlassDoorChecks {
	/** The cities and, in each, the buildings to check. */
	readonly cases: readonly { readonly city: CityLayout; readonly ids: readonly number[] }[];
	/** The fewest doors that stand in glazing (a shopfront, a tall lobby) the check must have met. */
	readonly minGlazedDoors: number;
}

/** Registers the checks: no pane a hit or a shattering can break covers any of a building's doors. */
export function glassDoorChecks({ cases, minGlazedDoors }: GlassDoorChecks): void {
	it('breaks no pane over a door: street doors, shop doors, a tall lobby’s doors', () => {
		const offenders: string[] = [];
		let glazed = 0;
		for (const { city, ids } of cases) {
			const panes = new Panes(city);
			// The panes as the facade alone cuts them: what a door stood in before #732.
			const bare = new Panes(city, () => []);
			for (const id of ids) {
				const doors = streetDoorsOf(city, id);
				if (!doors.length) continue;
				const all = bare.ofBuilding(id);
				glazed += doors.filter((d) => all.some((p) => paneOverDoor(p, d))).length;
				for (const p of panes.ofBuilding(id))
					for (const d of doors)
						if (paneOverDoor(p, d)) offenders.push(`building ${id}: pane ${p.id} over a door`);
			}
		}
		expect(offenders.slice(0, 10)).toEqual([]);
		// Not a vacuous pass: the sample holds doors that stand in glass.
		expect(glazed).toBeGreaterThanOrEqual(minGlazedDoors);
	});

	it('a hit right at a door breaks the glass beside it, never the door', () => {
		const offenders: string[] = [];
		let hits = 0;
		for (const { city, ids } of cases) {
			const panes = new Panes(city);
			for (const id of ids)
				for (const d of streetDoorsOf(city, id)) {
					const at = {
						x: (d.a[0] + d.b[0]) / 2 + d.out[0] * 1.5,
						y: (d.y0 + d.y1) / 2,
						z: (d.a[1] + d.b[1]) / 2 + d.out[1] * 1.5
					};
					hits++;
					for (const { pane } of panes.near(at, 12))
						if (paneOverDoor(pane, d))
							offenders.push(`building ${id}: pane ${pane.id} over a door`);
				}
		}
		expect(offenders.slice(0, 10)).toEqual([]);
		expect(hits).toBeGreaterThan(0);
	});
}
