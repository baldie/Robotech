// Where the jam observer takes a posted Scout to be going: as `stepScout` has it (#3619).
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../../src/core/math';
import { RANK } from '../../../src/core/earth/invidOrders';
import { scoutAt, type Scout } from '../../../src/core/earth/scout';
import { skyOf } from '../../../src/core/earth/scoutFly';
import { openTown, waysOf } from '../../../src/core/earth/soldierIndoors.checks';
import { goalOf } from './jams.frame';

const town = openTown(5);
const { buildings } = town.layout;
/** One posted beside house `id`, that sees its quarry at `at`. */
function watcher(id: number, at: Vec3): Scout {
	const { lot } = buildings[id]!;
	const post = { x: lot.x0 - 4, z: lot.z0, look: { x: lot.x0, z: lot.z0 }, building: id };
	const s = scoutAt(town, post, 0, 1);
	return {
		...s,
		alert: { ...s.alert, state: 'spotted', sees: true, at },
		told: { by: 7, rank: RANK.soldier, phase: 'go', ms: 0, at, leave: [], post }
	};
}

describe('the goal of a Scout posted at a house (#3619)', () => {
	const flat = buildings.findIndex((b) => !b.prefab);
	const home = buildings.findIndex((b) => !!b.prefab);

	it('is its post, with its quarry inside', () => {
		const inside = waysOf(town, flat).lookouts[0]!;
		expect(goalOf(watcher(flat, inside), town)!.goal).toMatch(/^post /);
	});

	it('is its quarry, up on the roof', () => {
		const { lot } = buildings[flat]!;
		const [x, z] = [(lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2];
		const y = skyOf(town.layout, town.world).roof(flat)!.surface(x, z);
		expect(goalOf(watcher(flat, { x, y, z }), town)!.goal).toBe('quarry');
	});

	it('is its quarry, out in the open on the lot', () => {
		const { lot } = buildings[home]!;
		const spot = { x: lot.x0 + 0.3, y: 0, z: lot.z0 + 0.3 };
		expect(town.indoors!.at(spot)).toBeUndefined();
		expect(goalOf(watcher(home, spot), town)!.goal).toBe('quarry');
	});
});
