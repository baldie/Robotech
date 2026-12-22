// The stairwell and wall joints (#311): David climbed a stair and, looking back
// down from the upper hall, saw the walls stop short of the floors, wall ends
// that did not meet, a flight's edge through a gap and gaps at the landings.
// These hold the geometry to the rules, on buildings picked to cover every plan
// and shape; since #533 the stair is open, and its holes railed. The checks are
// in stairwell.checks.ts; stairwell.sweep.test.ts runs them on every building.
import { describe, expect, it } from 'vitest';
import { interiorFor, type Interior } from './interior';
import { cityLayout } from './layout';
import { stairwellChecks } from './stairwell.checks';

// Picked to cover every plan and shape once, on seed 1, so the file stays fast:
// 0 shops, corridor, offices and a chamfered part; 2 open and hall floors;
// 4 a stepped tower on a drum, with a double-height lobby; 28 a wedge;
// 88 the tall shop building (90 in the grid city, before #664's avenue);
// 90 a 26-storey tower whose stair comes out on its roof (#680).
const BUILDINGS = [0, 2, 4, 28, 88, 90];
// With straight hold walls (#672), where they were picked.
const city = cityLayout(1, { hull: false });
const sample: Interior[] = BUILDINGS.map((id) => interiorFor(city, id));

describe('the stairwell and the walls round it (#311)', () => {
	stairwellChecks(sample, 1);

	it('lands the last flight on the roof where the stair comes out there (#680)', () => {
		// Building 90 of the avenue city: its top flight's head is on the roof at
		// 104.05, which the check above once took for thin air.
		const tower = sample.find((i) => i.id === 90)!;
		expect(tower.roof).not.toBeNull();
		expect(tower.stair.flights.at(-1)!.y1).toBeCloseTo(tower.roof!.y, 6);
		expect(tower.roof!.y).toBeCloseTo(104.05, 6);
	});
});
