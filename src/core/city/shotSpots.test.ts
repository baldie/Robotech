// `?shotpilot=` (#1315): where the pilot stands for a room's or the bunker's shot.
import { describe, expect, it } from 'vitest';
import { isHome } from './homes';
import { buildingAt } from './interior';
import { macrossCity } from './levels';
import { cityLayout } from './simCity';
import { consoleGap } from './storeConsole';
import { storeConsoles } from '../depot/console';
import { ECONOMY } from '../economy/economy';
import { bunkerStairSpot, CONSOLE_STEP, pickShotPilot, roomSpot, shotPilotSpot } from './shotSpots';
import { city } from './shotSpots.checks';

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

	it("steps up to a depot's store console, and a bunker's, facing it, its store in reach (#2176)", () => {
		const whole = cityLayout('', 5);
		for (const room of ['depot', 'bunker'] as const) {
			expect(pickShotPilot(`?shotpilot=console:${room}`)).toEqual({ kind: 'console', room });
			const spot = shotPilotSpot(whole, { kind: 'console', room })!;
			const at = storeConsoles(whole).find((c) => c.room === room)!.at;
			expect(consoleGap(at, spot.at.x, spot.at.z)).toBeCloseTo(CONSOLE_STEP, 6);
			expect(CONSOLE_STEP).toBeLessThan(ECONOMY.reach);
			expect(Math.cos(spot.yaw - at.yaw)).toBeCloseTo(-1, 6);
		}
		expect(pickShotPilot('?shotpilot=console:street')).toBeNull();
	});

	it("stands on the bunker's flight, below the street, facing down it", () => {
		const spot = bunkerStairSpot(city)!;
		expect(spot).not.toBeNull();
		expect(spot.at.y).toBeLessThan(0);
		expect(bunkerStairSpot(macrossCity(5))).toBeNull();
	});
});
