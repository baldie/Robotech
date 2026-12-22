// The beacon plants only on an open roof (#1096): one roof-exit building of
// each kind. Every one, over many cities, is in roofs.sweep.test.ts.
import { describe, expect, it } from 'vitest';
import { macrossCity } from '../city/levels';
import { inRoofRoom, type RoofRoom } from '../city/roofRooms';
import { beaconOffer, createBeacon, roofUnder, type RoofPart } from './beacon';
import { openRoofChecks, roofExits } from './roofs.checks';

describe('the beacon plants only on an open roof (#1096), a sample', () => {
	const city = macrossCity(5);
	openRoofChecks('city 5', city, roofExits(city, false));

	// A 40 m tower with a headhouse on its roof, by hand.
	const room: RoofRoom = {
		building: 1,
		x0: 10,
		x1: 14,
		z0: 10,
		z1: 16,
		y0: 36.7,
		y1: 43.3,
		on: 40
	};
	const tower: RoofPart = {
		building: 1,
		x0: 0,
		x1: 30,
		z0: 0,
		z1: 30,
		y0: 0,
		y1: 40,
		rooms: [room]
	};

	it('reads a headhouse as a roofed room: within its walls, floor to roof', () => {
		expect(inRoofRoom([room], { x: 12, y: 40, z: 12 })).toBe(true);
		expect(inRoofRoom([room], { x: 15, y: 40, z: 12 })).toBe(false);
		expect(inRoofRoom([room], { x: 12, y: 44, z: 12 })).toBe(false);
	});

	it('refuses under a ceiling, on the roof or not, and allows the open roof beside it', () => {
		const carried = { ...createBeacon(), phase: 'carried' as const };
		const site = { building: 0, at: { x: 0, y: 0, z: 0 }, yaw: 0 };
		expect(roofUnder([tower], { x: 12, y: 40, z: 12 })).toBeNull();
		expect(beaconOffer(carried, site, { x: 12, y: 40, z: 12 }, [tower])).toBe('roof');
		expect(roofUnder([tower], { x: 15, y: 40, z: 12 })).toBe(tower);
		// Under an overhang: a part over the pilot's head, though not round them.
		const overhang: RoofPart = { building: 1, x0: 20, x1: 30, z0: 0, z1: 30, y0: 44, y1: 50 };
		expect(roofUnder([tower, overhang], { x: 25, y: 40, z: 5 })).toBeNull();
		expect(roofUnder([tower, overhang], { x: 15, y: 40, z: 5 })).toBe(tower);
	});
});
