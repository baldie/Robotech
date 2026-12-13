import { describe, expect, it } from 'vitest';
import { cityLayout } from './layout';
import { checkStackStair, stackedIds, stackKinds } from './stackStair.checks';

// The stair through a stacked part's roof (#1249): on seed 1, the first
// building of each kind of stack (a box on a box, a drum on a box, a box
// overhanging a drum). stackStair.sweep.test.ts runs every stacked building of
// every seed. The pick builds no interior; only the three picked are laid out.
const city = cityLayout(1);
const picks = new Map<string, number>();
for (const id of stackedIds(city))
	for (const kind of stackKinds(city, id)) if (!picks.has(kind)) picks.set(kind, id);

describe('the stair through a stacked part’s roof (#1249)', () => {
	it('finds every kind of stack on seed 1', () => {
		expect([...picks.keys()].sort()).toEqual(
			['box->box', 'box->cylinder', 'cylinder->box overhung'].sort()
		);
	});
	for (const [kind, id] of picks)
		it(`opens the lower roof over the stair: ${kind} (building ${id})`, () => {
			expect(checkStackStair(city, id)).toBeGreaterThan(0);
		});
	it('leaves the roof whole where the stair does not go on up (a one-part building)', () => {
		const single = city.buildings.findIndex(
			(b, id) => b.parts.length === 1 && !b.depot && !stackedIds(city).includes(id)
		);
		expect(single).toBeGreaterThanOrEqual(0);
		expect(checkStackStair(city, single)).toBe(0);
	});
});
