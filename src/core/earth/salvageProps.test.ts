// #3444: the wrecked grey Alpha Fighter, the corporate office with its exterior
// stair to the rooftop AC, the server rack, open car hoods, floor pipes, separate
// gas station pumps, overturned rusty dumpster and Scout's five extras.
import { describe, expect, it } from 'vitest';
import { checkSalvageTown, walkUpOfficeStair } from './salvageProps.checks';
import { rulesFor } from './scrap.checks';
import { townLayout } from './town';

describe('Earth salvage props, wrecked Alpha and corporate office (#3444)', () => {
	it.each([1, 5, 42])(
		'places the office, exterior stair, rooftop AC, Alpha wreck and all salvage props cleanly (seed %i)',
		checkSalvageTown
	);

	it.each([1, 5, 42])(
		'lets a pilot on foot climb the office exterior metal stair straight onto the roof (seed %i)',
		walkUpOfficeStair
	);

	it('puts the wrecked Alpha in a different place on different runs', () => {
		const spots = [1, 5, 11, 42].map((s) => townLayout(s).alpha!);
		const unique = new Set(spots.map((a) => `${Math.round(a.x)},${Math.round(a.z)}`));
		expect(unique.size).toBe(spots.length);
	});

	it('generates shallow exposed floor pipe salvage spots indoors', () => {
		const r = rulesFor('&scout=off', 5);
		const layout = townLayout(5);
		const allIndoor = layout.buildings.flatMap((_, id) =>
			r.scrap!.places.some((p) => 'house' in p && p.house === id) ? r.scrap!.houses.of(id) : []
		);
		const floor = allIndoor.filter((p) => p.kind === 'floorpipes');
		expect(floor.length).toBeGreaterThan(0);
		for (const p of floor) {
			expect(p.up).toBe(true);
			expect(p.y - p.floor).toBeCloseTo(0.01, 2);
		}
	});
});
