// What the prop kits (#318) cost a frame, and how far each item is drawn.
// Engine-free, so the budget test can sweep a whole city without a GPU.
//
// The city's own budget (render/city/build.test.ts) is 450,000 triangles on a
// desktop and 300,000 on low power. The kits draw on top of the shell, less
// the kinds they stand in for (dressing.ts MODELLED_KINDS), so the frame's
// cost is the shell's plus the kit instances within reach of the eye; the
// reaches below are what keep that under the line (kit.test.ts measures it).
import type { Placement } from './dressing';
import { itemTriangles, type ItemRef } from './kits';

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
	lights: 90,
	trees: 70,
	street: 60,
	vending: 160,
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
const STAND_INS: Readonly<Record<string, readonly { suffix: string; reach: number }[]>> = {
	lights: [{ suffix: '.far', reach: 380 }],
	street: [{ suffix: '.far', reach: 180 }],
	trees: [
		{ suffix: '.mid', reach: 220 },
		{ suffix: '.far', reach: 1100 }
	]
};

/** One stand-in drawn for an item: from `near` metres (where the one before fades) out to `reach`. */
export interface StandIn {
	readonly item: ItemRef;
	readonly near: number;
	readonly reach: number;
}

/** The stand-ins drawn for `item` past its reach, nearest first; none for most. */
export function standInsOf(item: ItemRef, lowPower: boolean): StandIn[] {
	const kit = item.split('/')[0]!;
	const scale = lowPower ? LOW_POWER_REACH : 1;
	let near = reachOf(item, lowPower);
	return (STAND_INS[kit] ?? []).map(({ suffix, reach }) => {
		const s = { item: `${item}${suffix}` as ItemRef, near, reach: reach * scale };
		near = s.reach;
		return s;
	});
}

export function reachOf(item: ItemRef, lowPower: boolean): number {
	const kit = item.split('/')[0]!;
	return (REACH[kit] ?? 200) * (lowPower ? LOW_POWER_REACH : 1);
}

/**
 * Metres past its reach a fixed instance is still uploaded: the view gathers
 * them only every REGATHER metres of eye travel (props.ts), so it takes this
 * much slack. They shrink to nothing there, but their triangles still draw.
 */
export const GATHER_SLACK = 20;

/**
 * Triangles of the instances drawn from `eye`: those within reach, plus
 * `slack` metres (GATHER_SLACK for fixed placements; movers take none).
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
