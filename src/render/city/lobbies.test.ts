import { describe, expect, it } from 'vitest';
import type { StreetDoor } from '../../core/city/interior';
import { LOBBIES, pickCuts, fitLobbies, pickLobbies } from '../../core/city/stream';
import { lobbyBudgets } from './lobbies.checks';

describe('the lobbies round the pilot (#410)', () => {
	// Every eighth door; every door is in lobbies.sweep.test.ts, which `npm run ci`
	// and CI run (#472).
	lobbyBudgets(8);

	it('draws the nearest lobbies that fit under the cap, passing over one too big', () => {
		const cost = (id: number) => ({ 1: 900, 2: 1500, 3: 800, 4: undefined })[id];
		expect(fitLobbies([1, 2, 3, 4], cost, 2000)).toEqual([1, 3]);
		expect(fitLobbies([2, 1], cost, 2000)).toEqual([2]);
		expect(fitLobbies([4], cost, 2000)).toEqual([]);
	});

	it('keeps an open door open out to the close line, and opens none past the open line', () => {
		const door = (x: number): StreetDoor => ({
			a: [x - 1.2, 0],
			b: [x + 1.2, 0],
			out: [0, -1],
			y0: 0.3,
			y1: 3,
			shop: false,
			street: true
		});
		const at = (d: number) => ({
			doorsNear: (_x: number, _z: number, reach: number) =>
				[{ id: 7, door: door(d), d }].filter((n) => n.d <= reach)
		});
		expect(pickLobbies(at(LOBBIES.open - 1), 0, 0, 0, -1, [], false)).toEqual([7]);
		expect(pickLobbies(at(LOBBIES.open + 1), 0, 0, 0, -1, [], false)).toEqual([]);
		expect(pickLobbies(at(LOBBIES.open + 1), 0, 0, 0, -1, [7], false)).toEqual([7]);
		expect(pickLobbies(at(LOBBIES.close + 1), 0, 0, 0, -1, [7], false)).toEqual([]);
		// Not the building the pilot is at, and not from a floor up.
		expect(pickLobbies(at(5), 0, 0, 0, 7, [], false)).toEqual([]);
		expect(pickLobbies(at(5), 0, 12, 0, -1, [], false)).toEqual([]);
		// The cut: the pilot's door first, then the lobbies'.
		const mine = door(0);
		expect(pickCuts(at(5), 0, 0, mine, [7], 4)).toEqual([mine, door(5)]);
		expect(pickCuts(at(5), 0, 0, null, [], 4)).toEqual([]);
	});
});
