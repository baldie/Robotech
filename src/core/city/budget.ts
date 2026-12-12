// What the prop kits (#318) cost a frame, and how far each item is drawn.
// Engine-free, so the budget test can sweep a whole city without a GPU.
//
// The city's own budget (render/city/build.test.ts) is 450,000 triangles on a
// desktop and 300,000 on low power. The kits draw on top of the shell, less
// the kinds they stand in for (dressing.ts MODELLED_KINDS), so the frame's
// cost is the shell's plus the kit instances within reach of the eye; the
// reaches below are what keep that under the line (kit.test.ts measures it).
import type { Placement } from './dressing';
import { itemTriangles, shut, type ItemRef } from './kits';

/**
 * Metres within which an item's full model is drawn, by kit, on a desktop.
 * A car is the pack's own, every triangle, and none is drawn past 130 m: a
 * simplified car lost its wheels and lamps (#330), so the far ones go instead.
 */
const REACH: Readonly<Record<string, number>> = {
	car1: 130,
	car2: 130,
	car3: 130,
	car4: 130,
	suv: 130,
	rivercars: 130,
	lights: 90,
	trees: 70,
	grove: 70,
	street: 60,
	vending: 160,
	// The air conditioners on the walls (#1060): near the eye only, as the facade relief.
	acunit: 90,
	boxes: 110,
	furniture: 80
};

/** Low power draws every item over a shorter reach. */
export const LOW_POWER_REACH = 0.6;

/**
 * The coarser stand-ins drawn past an item's full model, nearest first, by
 * kit: `<item><suffix>` out to `reach` metres on a desktop, each from where
 * the one before it fades out. The full model is always the pack's own, every
 * triangle of it (#330); only these are simplified (tools/assets/kits.ts).
 */
const CAR_HULL = [{ suffix: '.far', reach: 300 }] as const;
const TREE_STAND_INS = [
	{ suffix: '.mid', reach: 220 },
	{ suffix: '.far', reach: 1100 }
] as const;

const STAND_INS: Readonly<Record<string, readonly { suffix: string; reach: number }[]>> = {
	// A box hull past the car's own reach, so it does not pop in at 130 m (#330).
	car1: CAR_HULL,
	car2: CAR_HULL,
	car3: CAR_HULL,
	car4: CAR_HULL,
	suv: CAR_HULL,
	rivercars: CAR_HULL,
	lights: [{ suffix: '.far', reach: 380 }],
	street: [{ suffix: '.far', reach: 180 }],
	trees: TREE_STAND_INS,
	// The grove (#632): the same reaches, each stand-in no heavier than the old one's.
	grove: TREE_STAND_INS
};

/** One stand-in drawn for an item: from `near` metres (where the one before fades) out to `reach`. */
export interface StandIn {
	readonly item: ItemRef;
	readonly near: number;
	readonly reach: number;
}

const standInCache = [
	new Map<ItemRef, readonly StandIn[]>(),
	new Map<ItemRef, readonly StandIn[]>()
];

/**
 * The stand-ins drawn for `item` past its reach, nearest first; none for most.
 * Kept per item: the budget sweep asks once per placement per eye.
 */
export function standInsOf(item: ItemRef, lowPower: boolean): readonly StandIn[] {
	const cache = standInCache[lowPower ? 1 : 0]!;
	const known = cache.get(item);
	if (known) return known;
	const kit = item.split('/')[0]!;
	const scale = lowPower ? LOW_POWER_REACH : 1;
	let near = reachOf(item, lowPower);
	// A car with its door left open (#1044) is the shut car's hull past its reach; rubble has none.
	const own = item.endsWith('.open') ? shut(item) : item;
	const made = (item.includes('/rubble-') ? [] : (STAND_INS[kit] ?? [])).map(
		({ suffix, reach }) => {
			const s = { item: `${own}${suffix}` as ItemRef, near, reach: reach * scale };
			near = s.reach;
			return s;
		}
	);
	cache.set(item, made);
	return made;
}

/**
 * Items drawn farther than their kit (#386): the street lamp is the shell's
 * own geometry when it is off, seen across the whole city, so the instanced
 * one is too (the city is 2400 m wide).
 */
const ITEM_REACH: Readonly<Partial<Record<ItemRef, number>>> = { 'street/lamp': 1300 };

export function reachOf(item: ItemRef, lowPower: boolean): number {
	const own = ITEM_REACH[item];
	if (own !== undefined) return own * (lowPower ? LOW_POWER_REACH : 1);
	const kit = item.split('/')[0]!;
	return (REACH[kit] ?? 200) * (lowPower ? LOW_POWER_REACH : 1);
}

/**
 * Metres from the eye a kit's props still throw a shadow (#334, City shadows);
 * kits not here throw none. The shadow is a silhouette drawn from the coarsest
 * stand-in, so this is shorter than the draw's reach, and always inside the
 * span the item is wholly drawn: a prop dissolving out (#353) never leaves a
 * full shadow behind (budget.test.ts holds every kit to it).
 */
const CAST_REACH: Readonly<Record<string, number>> = {
	trees: 260,
	grove: 260,
	car1: 90,
	car2: 90,
	car3: 90,
	car4: 90,
	suv: 90,
	rivercars: 90,
	lights: 110,
	vending: 90,
	street: 50
};

/** A touch device shadows trees and the tall kit only, over a shorter reach. */
const LOW_POWER_CASTERS: ReadonlySet<string> = new Set(['trees', 'grove', 'lights', 'vending']);

export function castReachOf(kit: string, lowPower: boolean): number {
	if (lowPower && !LOW_POWER_CASTERS.has(kit)) return 0;
	return (CAST_REACH[kit] ?? 0) * (lowPower ? LOW_POWER_REACH : 1);
}

/** The kits that throw shadows. */
export const CASTING_KITS: readonly string[] = Object.keys(CAST_REACH);

/**
 * Metres past its reach a fixed instance is still uploaded: the view gathers
 * them only every REGATHER metres of eye travel (props.ts), so it takes this
 * much slack. They shrink to nothing there, but their triangles still draw.
 */
export const GATHER_SLACK = 20;

/**
 * Triangles of the instances drawn from `eye`: those within reach, plus
 * `slack` metres (GATHER_SLACK, as the view gathers them).
 */
export function trianglesFrom(
	placements: readonly Pick<Placement, 'item' | 'x' | 'y' | 'z'>[],
	eye: readonly [number, number, number],
	lowPower: boolean,
	slack = 0
): number {
	let n = 0;
	for (const p of placements) {
		const r = reachOf(p.item, lowPower) + slack;
		const dx = p.x - eye[0],
			dy = p.y - eye[1],
			dz = p.z - eye[2];
		const d2 = dx * dx + dy * dy + dz * dz;
		if (d2 <= r * r) n += itemTriangles(p.item);
		// A stand-in fades in from 0.85 of the reach before it, so both draw there.
		for (const s of standInsOf(p.item, lowPower)) {
			const far = s.reach + slack;
			const near = Math.max(0, s.near * 0.85 - slack);
			if (d2 >= near * near && d2 <= far * far) n += itemTriangles(s.item);
		}
	}
	return n;
}
