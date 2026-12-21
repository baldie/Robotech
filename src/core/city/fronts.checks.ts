// Street furniture faces the right way (#1155), shared by two test files (#472):
//
//   fronts.test.ts        one seeded city, in `npm run ci:fast`;
//   fronts.sweep.test.ts  six cities, the exhaustive sweep, in `npm test`,
//                         `npm run ci` and CI's `ci` job.
//
// Each placed item's front is measured from its baked model
// (tools/assets/fronts.ts), never taken from kits.ts ITEM_FRONTS, so a wrong
// table fails here as a wrong bake does. Then, for every bench, shelter,
// vending machine, post box, phone booth and lamp the dressing places, on both
// tiers, the packs' props and the old (`withOldProps`):
// - a bench, a shelter or a vending machine opens to the street, its back to
//   the shops; a post box or a phone booth opens to the walkway; a lamp hangs
//   its head where the layout's lamp did (over the road);
// - nothing's back, nor the room a step in front of it, is inside a building's lot.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { beforeAll, expect, it } from 'vitest';
import { bakedFronts, FRONT_RULES, type BakedFront } from '../../../tools/assets/fronts';
import { dressCity, towardStreet, type Placement } from './dressing';
import { buildingAt } from './interior';
import { itemSize } from './kits';
import { withOldProps, type CityLayout } from './layout';
import { isLampItem } from './streetProps';
import { parkPlan } from './parkPlan';

/** Room to sit or stand in front of a bench, a shelter, a machine or a post box, metres. */
export const FRONT_ROOM = 0.6;

/** Items that open to the street, and those that open to the walkway. */
const TO_STREET = /\/(bench|shelter|vending)$/;
const TO_WALK = /^jsprops\/(mailbox|phone)$/;

export interface FrontChecks {
	readonly cities: readonly CityLayout[];
	/** The fewest checked placements of each kind, so it never passes on nothing. */
	readonly min: { readonly street: number; readonly walk: number; readonly lamp: number };
}

/** Inside a park or plaza with a plan (#2274): its benches face in, not the street. */
function inLaidOut(city: CityLayout, p: Placement): boolean {
	return city.open.some(
		(o) => p.x > o.x0 && p.x < o.x1 && p.z > o.z0 && p.z < o.z1 && parkPlan(o, o.kind) !== null
	);
}

/** The unit vector a placement's real front points along, from its measured baked front. */
export function frontOf(p: Placement, front: BakedFront): [number, number] {
	const yaw = p.yaw + front.yaw;
	// Babylon's yaw: local z -> (sin, cos).
	return [Math.sin(yaw), Math.cos(yaw)];
}

export function frontChecks({ cities, min }: FrontChecks): void {
	let fronts: Map<string, BakedFront>;
	beforeAll(async () => {
		fronts = await bakedFronts(Object.keys(FRONT_RULES));
	});

	it('turns every bench, shelter, machine, post box and lamp to face its side, on either tier', () => {
		const offenders: string[] = [];
		const seen = { street: 0, walk: 0, lamp: 0 };
		for (const base of cities)
			for (const city of [base, withOldProps(base)])
				for (const lowPower of [false, true])
					for (const p of dressCity(city, { lowPower })) {
						const front = fronts.get(p.item);
						if (!front) continue;
						const at = `seed ${city.seed}${city.oldProps ? ' old' : ''}${lowPower ? ' low' : ''} ${p.item} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`;
						const [fx, fz] = frontOf(p, front);
						let want: readonly [number, number];
						if (isLampItem(p.item)) {
							const yaw = city.props[p.prop]!.yaw;
							want = [Math.sin(yaw), Math.cos(yaw)];
							seen.lamp++;
						} else if (/\/bench$/.test(p.item) && inLaidOut(city, p)) {
							// A park's or plaza's bench faces its court, its green or its path (#2274, parkPlan.test).
							continue;
						} else if (TO_STREET.test(p.item) || TO_WALK.test(p.item)) {
							const street = towardStreet(city, p);
							const sign = TO_WALK.test(p.item) ? -1 : 1;
							want = [street[0] * sign, street[1] * sign];
							seen[sign > 0 ? 'street' : 'walk']++;
						} else continue;
						if (fx * want[0] + fz * want[1] < 0.7)
							offenders.push(
								`${at}: faces ${fx.toFixed(2)},${fz.toFixed(2)}, wants ${want[0].toFixed(2)},${want[1].toFixed(2)}`
							);
					}
		expect(offenders.slice(0, 10)).toEqual([]);
		expect(seen.street).toBeGreaterThanOrEqual(min.street);
		expect(seen.walk).toBeGreaterThanOrEqual(min.walk);
		expect(seen.lamp).toBeGreaterThanOrEqual(min.lamp);
	});

	it('stands no back, and no room in front, inside a building', () => {
		const offenders: string[] = [];
		for (const base of cities)
			for (const city of [base, withOldProps(base)])
				for (const p of dressCity(city, { lowPower: false })) {
					const front = fronts.get(p.item);
					if (!front || !(TO_STREET.test(p.item) || TO_WALK.test(p.item))) continue;
					const [fx, fz] = frontOf(p, front);
					const half = (itemSize(p.item)[2] * p.scale) / 2;
					const at = `seed ${city.seed}${city.oldProps ? ' old' : ''} ${p.item} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`;
					if (buildingAt(city, p.x - fx * half, p.z - fz * half) >= 0)
						offenders.push(`${at}: its back is in a building`);
					const ahead = half + FRONT_ROOM;
					if (buildingAt(city, p.x + fx * ahead, p.z + fz * ahead) >= 0)
						offenders.push(`${at}: it faces a building a step away`);
				}
		expect(offenders.slice(0, 10)).toEqual([]);
	});
}
