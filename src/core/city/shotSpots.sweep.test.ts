// The slower cases of shotSpots.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { buildingAt } from './interior';
import { pickShotPilot, shotPilotSpot, VENUE_USES, venueSpot } from './shotSpots';
import { city } from './shotSpots.checks';

describe('?shotpilot= (#1315)', () => {
	it('stands in a lobby by its lounge or desk and in a shop by its venue pieces (#1313)', () => {
		expect(pickShotPilot('?shotpilot=venue:lobby')).toEqual({ kind: 'venue', use: 'lobby' });
		expect(pickShotPilot('?shotpilot=venue:bar')).toEqual({ kind: 'venue', use: 'bar' });
		expect(pickShotPilot('?shotpilot=venue:pool')).toBeNull();
		for (const use of VENUE_USES) {
			const spot = venueSpot(city, use)!;
			expect(spot, use).not.toBeNull();
			expect(buildingAt(city, spot.at.x, spot.at.z), use).toBeGreaterThanOrEqual(0);
			expect(shotPilotSpot(city, { kind: 'venue', use })).toEqual(spot);
		}
	});
});
