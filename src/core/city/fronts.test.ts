import { describe, expect, it } from 'vitest';
import { bakedFronts, FRONT_RULES } from '../../../tools/assets/fronts';
import { frontChecks } from './fronts.checks';
import { frontYaw, ITEM_FRONTS, type ItemRef } from './kits';
import { macrossCity } from './levels';
import { itemsOf, OLD_PROPS, PROP_ROLES } from './streetProps';

// Street furniture faces the right way (#1155). Every street-furniture item's
// front is measured from its baked model (tools/assets/fronts.ts); the
// placement checks over one city are fronts.checks.ts, six cities in
// fronts.sweep.test.ts.

/** Every item the dressing puts in a furniture role, the packs' and the old. */
const FURNITURE = [
	...new Set<ItemRef>(PROP_ROLES.flatMap((r) => [...itemsOf(r), OLD_PROPS[r]]))
].filter((i) => i !== OLD_PROPS.lamp);

describe('each street-furniture item’s front, from its baked model (#1155)', () => {
	it('knows how every furniture item shows its front', () => {
		expect(FURNITURE.filter((i) => !(i in FRONT_RULES))).toEqual([]);
	});

	it('turns each by where its front really is (kits.ts ITEM_FRONTS)', async () => {
		const fronts = await bakedFronts(FURNITURE);
		const wrong: string[] = [];
		for (const item of FURNITURE) {
			const front = fronts.get(item);
			// No front (a bin, a pot plant): nothing to turn.
			const want = front?.yaw ?? 0;
			// The evidence leans clearly one way: 5 cm at least.
			if (front) expect(Math.abs(front.lean), item).toBeGreaterThan(0.05);
			if (Math.abs(frontYaw(item) - want) > 1e-9)
				wrong.push(`${item}: front at ${want.toFixed(2)}, turned by ${frontYaw(item).toFixed(2)}`);
		}
		expect(wrong).toEqual([]);
		// Nothing turned that is not furniture the test measures.
		expect(Object.keys(ITEM_FRONTS).filter((i) => !FURNITURE.includes(i as ItemRef))).toEqual([]);
	});
});

describe('street furniture faces its side, one city (#1155)', () => {
	frontChecks({ cities: [macrossCity(5)], min: { street: 20, walk: 5, lamp: 100 } });
});
