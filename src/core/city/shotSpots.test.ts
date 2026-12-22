// `?shotpilot=` (#1315): where the pilot stands for a room's or the bunker's shot.
import { describe, expect, it } from 'vitest';
import { withDepots } from '../depot/depots';
import { isHome } from './homes';
import { buildingAt } from './interior';
import { macrossCity } from './levels';
import {
	bunkerStairSpot,
	pickShotPilot,
	roomSpot,
	shotPilotSpot,
	VENUE_USES,
	venueSpot
} from './shotSpots';

const city = withDepots(macrossCity(5));

describe('?shotpilot= (#1315)', () => {
	it('reads a point, a room or the bunker stair', () => {
		expect(pickShotPilot('')).toBeNull();
		expect(pickShotPilot('?shotpilot=room:kitchen')).toEqual({ kind: 'room', use: 'kitchen' });
		expect(pickShotPilot('?shotpilot=room:attic')).toBeNull();
		expect(pickShotPilot('?shotpilot=bunker:stair')).toEqual({ kind: 'bunker' });
		expect(pickShotPilot('?shotpilot=sealed:roof')).toEqual({ kind: 'sealed' });
		const p = pickShotPilot('?shotpilot=1:2:3:90');
		expect(p?.kind).toBe('point');
		if (p?.kind === 'point') {
			expect(p.spot.at).toEqual({ x: 1, y: 2, z: 3 });
			expect(p.spot.yaw).toBeCloseTo(Math.PI / 2);
		}
	});

	it("stands in a home's kitchen, over its floor, the same spot every time", () => {
		const spot = roomSpot(city, 'kitchen')!;
		expect(spot).not.toBeNull();
		const id = buildingAt(city, spot.at.x, spot.at.z);
		expect(id).toBeGreaterThanOrEqual(0);
		expect(isHome(city, id)).toBe(true);
		expect(spot.at.y).toBeGreaterThan(city.buildings[id]!.parts[0]!.y0 + 2);
		expect(roomSpot(city, 'kitchen')).toEqual(spot);
		expect(shotPilotSpot(city, { kind: 'room', use: 'kitchen' })).toEqual(spot);
	});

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

	it("stands on the bunker's flight, below the street, facing down it", () => {
		const spot = bunkerStairSpot(city)!;
		expect(spot).not.toBeNull();
		expect(spot.at.y).toBeLessThan(0);
		expect(bunkerStairSpot(macrossCity(5))).toBeNull();
	});
});
