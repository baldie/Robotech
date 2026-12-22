import { describe, expect, it } from 'vitest';
import { bunkerCity } from '../depot/bunker.checks';
import { REPAIR } from '../depot/repair';
import { EXPERIMENTS } from '../experiments';
import { bunkerDress, bunkerDressSeed, BUNKER_DRESS } from './bunkerDress';
import { checkBunkerDress } from './bunkerDress.checks';
import { itemTriangles } from './kits';
import { CONSOLE_ITEM } from './storeConsole';
import { cityLayout } from './simCity';

// A sample of seeds (#472): every bunker of each. bunkerDress.sweep.test runs every seed.
describe("the depot bunker's room dressed as a room inside a warship (#1214)", () => {
	for (const seed of [0, 7, 29])
		it(`city ${seed}: every room dressed, in budget, on its walls, clear of the stair, the walk and the rack`, () => {
			checkBunkerDress(bunkerCity(seed));
		});

	it("keeps the rack's reach the repair's", () => {
		expect(BUNKER_DRESS.rackReach).toBe(REPAIR.rackReach);
	});

	it('draws its own stream: the same room, the same pieces; another room, its own', () => {
		const layout = bunkerCity(7);
		const rooms = layout.buildings.flatMap((b, id) => (b.bunker ? [{ id, b: b.bunker }] : []));
		const [r0, r1] = rooms;
		const a = bunkerDress(r0!.b, bunkerDressSeed(layout.seed, r0!.id));
		expect(bunkerDress(r0!.b, bunkerDressSeed(layout.seed, r0!.id))).toEqual(a);
		expect(bunkerDressSeed(layout.seed, r0!.id)).not.toBe(bunkerDressSeed(layout.seed, r1!.id));
	});

	it('leaves out its optional pieces, in order, to stay in budget in the largest room', () => {
		const layout = bunkerCity(0);
		const b = layout.buildings.find((x) => x.bunker)!.bunker!;
		// Every seed of the room's stream: never over, and the core pieces always in.
		for (let s = 0; s < 64; s++) {
			const d = bunkerDress(b, s);
			// The store's console (#2176) is over and above it.
			expect(
				d.placements
					.filter((p) => p.item !== CONSOLE_ITEM)
					.reduce((n, p) => n + itemTriangles(p.item), 0)
			).toBeLessThanOrEqual(BUNKER_DRESS.budget);
			expect(d.placements.some((p) => p.item === 'bunkerdress/pallet-rack')).toBe(true);
		}
	});

	it('is standard (David, #1252): the old `?bunkerdress=off` dresses them too', () => {
		expect(cityLayout('?bunkerdress=off', 7).plainBunkers).toBeUndefined();
		expect(cityLayout('', 7).plainBunkers).toBeUndefined();
		expect(EXPERIMENTS.some((e) => e.param === 'bunkerdress')).toBe(false);
	});
});
