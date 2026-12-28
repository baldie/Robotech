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

	it('is its quarry, down at the low eaves of a ranch home, no higher than its rooms are', () => {
		const sky = skyOf(town.layout, town.world);
		const eaves = buildings.flatMap(({ prefab, lot }, id) => {
			const roof = prefab?.id.startsWith('ranch') && sky.roof(id);
			if (!roof) return [];
			const out: { id: number; p: Vec3 }[] = [];
			for (let x = lot.x0 + 0.5; x < lot.x1; x++)
				for (let z = lot.z0 + 0.5; z < lot.z1; z++) {
					const p = { x, y: roof.surface(x, z), z };
					if (sky.roofUnder(p) === id && town.indoors!.at(p) === id) out.push({ id, p });
				}
			return out;
		});
		expect(eaves.length).toBeGreaterThan(0);
		for (const { id, p } of eaves) expect(goalOf(watcher(id, p), town)!.goal).toBe('quarry');
	});

	it('is its quarry, out in the open on the lot', () => {
		const { lot } = buildings[home]!;
		const spot = { x: lot.x0 + 0.3, y: 0, z: lot.z0 + 0.3 };
		expect(town.indoors!.at(spot)).toBeUndefined();
		expect(goalOf(watcher(home, spot), town)!.goal).toBe('quarry');
	});
});
