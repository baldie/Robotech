// What a shopping street left behind in the evacuation (#1212, the city
// upgrade's slice N3): shopping carts, baskets, hand trucks and cardboard boxes
// on the pavements outside the shops, a MARKET's most of all. Engine-free.
//
// evacuation.ts lays every thing out; here is which shop kind a spot stands
// outside and what may lie there instead of a suitcase or a bag, and the kit
// instances the new kinds are drawn as (the Supermarket pack's own models, the
// sealed `marketprops` kit), handed to the street's props beside the jam cars.
// The five old kinds stay shapes (render/city/evacuationGeometry).
import type { Placement } from './dressing';
import type { Thing, ThingKind } from './evacuation';
import { itemSize, type ItemRef } from './kits';
import type { CityLayout } from './layout';

/** A shop's sign on its front, at street level: where its customers dropped things. */
export interface ShopFront {
	readonly x: number;
	readonly z: number;
	readonly label: string;
}

/** Metres on plan from a shop's sign within which a spot is outside that shop. */
export const SHOP_NEAR = 8;

/**
 * How likely a thing outside a shop is one of the shop's (cart, basket, hand
 * truck, box) rather than a traveller's, and which. A MARKET's pavement is
 * mostly carts and baskets; another shop's, boxes and hand trucks; a street
 * with no shop, now and then a box or a hand truck off a delivery. Pacing
 * guess (#1212, Taste.md).
 */
export const SHOP_THINGS = {
	market: {
		chance: 0.8,
		kinds: [
			['cart', 0.45],
			['basket', 0.3],
			['handtruck', 0.1],
			['box', 0.15]
		]
	},
	shop: {
		chance: 0.3,
		kinds: [
			['cart', 0.15],
			['basket', 0.25],
			['handtruck', 0.25],
			['box', 0.35]
		]
	},
	street: {
		chance: 0.05,
		kinds: [
			['handtruck', 0.4],
			['box', 0.6]
		]
	}
} as const satisfies Record<
	string,
	{ chance: number; kinds: readonly (readonly [ThingKind, number])[] }
>;

/**
 * A MARKET's own pavement (#1212): how likely one of its fronts has a cart or
 * a basket left before it (fewer on a phone), laid after every other thing,
 * and the carts' share.
 * Pacing guess (Taste.md).
 */
export const MARKET_THINGS = { chance: { desktop: 0.7, lowPower: 0.4 }, cart: 0.65 } as const;

/** Of the carts, the share left lying on their side. */
export const TIPPED_CARTS = 0.35;

/** The kinds the shops add, drawn as kit instances. */
export const GOODS_KINDS: readonly ThingKind[] = ['cart', 'basket', 'handtruck', 'box'];

/** The kit (tools/assets/kits.ts `marketprops`). */
export const GOODS_KIT = 'marketprops';

/** The kit's items, by kind: a box is shut or open by its variant. */
export const GOODS_ITEMS = {
	cart: ['marketprops/cart'],
	basket: ['marketprops/basket'],
	handtruck: ['marketprops/handtruck'],
	box: ['marketprops/box', 'marketprops/boxopen']
} as const satisfies Partial<Record<ThingKind, readonly ItemRef[]>>;

/**
 * The pack's real sizes, made a little larger, as the old things are
 * (a suitcase 1.35, a bike 1.25): toy-sized, to read from a cockpit.
 * Silhouettes guess (#1212, Taste.md).
 */
export const GOODS_SCALE = 1.3;

/** The most triangles one thing may cost (#1212's budget). */
export const GOODS_TRIANGLE_CAP = 700;

/** Every shop sign at street level in `layout`. */
export function shopFronts(layout: CityLayout): ShopFront[] {
	return layout.signs
		.filter((s) => !s.roof && s.building !== undefined)
		.map((s) => ({ x: s.x, z: s.z, label: s.label }));
}

/** Which kind of pavement (x, z) is: outside a MARKET, outside another shop, or neither. */
export function frontAt(
	fronts: readonly ShopFront[],
	x: number,
	z: number
): keyof typeof SHOP_THINGS {
	let best: ShopFront | null = null;
	let near = SHOP_NEAR;
	for (const f of fronts) {
		const d = Math.hypot(f.x - x, f.z - z);
		if (d < near) {
			near = d;
			best = f;
		}
	}
	if (!best) return 'street';
	return best.label === 'MARKET' ? 'market' : 'shop';
}

/**
 * What a shop left at (x, z), or null for the old kind: drawn from `rnd`, the
 * shops' own stream, so the old kinds' draws never shift.
 */
export function shopThing(
	rnd: () => number,
	fronts: readonly ShopFront[],
	x: number,
	z: number
): { kind: ThingKind; tipped: { tipped?: true } } | null {
	const rule = SHOP_THINGS[frontAt(fronts, x, z)];
	if (rnd() >= rule.chance) return null;
	let r = rnd() * rule.kinds.reduce((sum, [, w]) => sum + w, 0);
	let kind: ThingKind = rule.kinds[0][0];
	for (const [k, w] of rule.kinds) {
		if ((r -= w) < 0) {
			kind = k;
			break;
		}
	}
	const tipped = kind === 'cart' && rnd() < TIPPED_CARTS;
	return { kind, tipped: tipped ? { tipped: true } : {} };
}

/** The kit item a thing of the shops' kinds is drawn as, or null for an old kind (a shape). */
export function goodsItem(t: Pick<Thing, 'kind' | 'variant'>): ItemRef | null {
	const items = (GOODS_ITEMS as Partial<Record<ThingKind, readonly ItemRef[]>>)[t.kind];
	if (!items) return null;
	return items[Math.min(items.length - 1, Math.floor(t.variant * items.length))]!;
}

/**
 * The kit instances for the shops' things, for the street's props to draw (and
 * break: core/city/breakables) beside the jam cars. A tipped cart lies on its
 * side, its handle toward its yaw, centred on the thing's spot and resting on
 * its depth.
 */
export function goodsPlacements(things: readonly Thing[]): Placement[] {
	const out: Placement[] = [];
	for (const t of things) {
		const item = goodsItem(t);
		if (!item) continue;
		if (!t.tipped) {
			out.push({ item, x: t.x, y: t.y, z: t.z, yaw: t.yaw, scale: GOODS_SCALE, prop: -1 });
			continue;
		}
		const [, h, d] = itemSize(item);
		// Its top swings to its front (Placement.tip): shift it back half its height.
		const back = (h * GOODS_SCALE) / 2;
		out.push({
			item,
			x: t.x - Math.sin(t.yaw) * back,
			y: t.y,
			z: t.z - Math.cos(t.yaw) * back,
			yaw: t.yaw,
			scale: GOODS_SCALE,
			prop: -1,
			tip: Math.PI / 2,
			rise: (d * GOODS_SCALE) / 2
		});
	}
	return out;
}
