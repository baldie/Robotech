// #3444: the wrecked grey Alpha Fighter, the corporate office with its exterior
// stair to the rooftop AC, the server rack, open car hoods, floor pipes, separate
// gas station pumps, overturned rusty dumpster and Scout's five extras.
import { describe, expect, it } from 'vitest';
import { NO_TEARS } from '../city/reliefRuin';
import { RUIN, type Hurt } from '../city/ruin';
import { RuinSim } from '../city/ruinSim';
import { furnitureBoxes } from '../city/solids';
import { officeOwners, officeStairBoxes } from './officeStair';
import { openGround } from './openGround';
import {
	checkAlphaOffProps,
	checkCratesOffStair,
	checkSalvageTown,
	walkUpOfficeStair
} from './salvageProps.checks';
import { townOf } from './scout.checks';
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

	// A crate stood on the first steps or at the foot of these (#4216).
	it.each([19, 55, 71, 108])('leaves no crate in the way up the stair (seed %i, #4216)', (seed) => {
		walkUpOfficeStair(seed);
		checkCratesOffStair(seed);
	});

	it.each([1, 5, 42])(
		'takes the exterior stair and the rooftop AC down with the office, and stands them again on a new run (seed %i)',
		(seed) => {
			const { sim } = townOf(seed);
			const { layout, world } = sim;
			const id = layout.officeStair!.building;
			const { walk, rails, posts } = officeStairBoxes(layout.officeStair!);
			const [ac] = [...officeOwners(layout, sim.dressing).keys()];
			expect(ac?.item).toBe('salvage/ac-group');
			// Each fitting where the world has it: the box objects its sink moves in place.
			const like = [...walk, ...rails, ...posts, ...furnitureBoxes([ac!])];
			const fittings = like.map(({ center, half }) => {
				const e = world.boxes.find(
					({ box: b }) =>
						b.center.x === center.x &&
						b.center.y === center.y &&
						b.center.z === center.z &&
						b.half.x === half.x &&
						b.half.y === half.y &&
						b.half.z === half.z
				);
				expect(e, 'in the world').toBeDefined();
				return e!.box;
			});
			const topOf = (b: { center: { y: number }; half: { y: number } }) => b.center.y + b.half.y;
			const stood = fittings.map(topOf);
			const foot = layout.officeStair!.rect;
			const mid = { x: (foot.x0 + foot.x1) / 2, z: (foot.z0 + foot.z1) / 2 };
			const pushed = (down: readonly number[]) => {
				const at = openGround(layout, world.boxes, down).free(mid);
				return Math.hypot(at.x - mid.x, at.z - mid.z);
			};
			expect(pushed([])).toBeGreaterThan(0.5);

			const ruins = new RuinSim(sim);
			const hurt: Hurt = {
				hp: 0,
				level: 4,
				wound: true,
				rumbleAt: 0,
				fallAt: RUIN.rumbleS,
				settled: true,
				hits: []
			};
			ruins.stand(
				{ buildings: { hurt: { [id]: hurt }, pending: [] }, tears: NO_TEARS, thrown: [] },
				(RUIN.rumbleS + RUIN.sinkS + 2) * 1000
			);
			try {
				expect(ruins.fallen(id)).toBe(true);
				expect(fittings.filter((b) => topOf(b) > 0)).toEqual([]);
				expect(pushed([id])).toBeLessThan(0.05);
			} finally {
				ruins.stand(undefined, 0);
			}
			expect(fittings.map(topOf)).toEqual(stood);
		}
	);

	it('puts the wrecked Alpha in a different place on different runs', () => {
		const spots = [1, 5, 11, 42].map((s) => townLayout(s).alpha!);
		const unique = new Set(spots.map((a) => `${Math.round(a.x)},${Math.round(a.z)}`));
		expect(unique.size).toBe(spots.length);
	});

	// Seed 85 is the ticket's: the bigger town (#3815) moved its tree. The others had one under the wreck since.
	it.each([85, 183, 478])(
		"lays the wrecked Alpha on none of the town's own trees (seed %i, #3991)",
		checkAlphaOffProps
	);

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
