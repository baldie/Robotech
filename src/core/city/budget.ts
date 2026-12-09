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

/** Metres within which an item is drawn, by kit, on a desktop. */
const REACH: Readonly<Record<string, number>> = {
	car1: 420,
	car2: 420,
	car3: 420,
	car4: 420,
	suv: 420,
	lights: 380,
	trees: 260,
	street: 180,
	vending: 160,
	boxes: 110,
	furniture: 80
};

/** Low power draws every item over a shorter reach. */
export const LOW_POWER_REACH = 0.6;

/**
 * Kits whose items have a coarse `<item>.far` stand-in, and how far it is
 * drawn: from where the near item fades out to this many metres.
 */
const FAR_REACH: Readonly<Record<string, number>> = { trees: 1100 };

/** The far reach of an item with a stand-in, or 0 when it has none. */
export function farReachOf(item: ItemRef, lowPower: boolean): number {
	const kit = item.split('/')[0]!;
	return (FAR_REACH[kit] ?? 0) * (lowPower ? LOW_POWER_REACH : 1);
}

/** The stand-in drawn for `item` past its reach. */
export function farItem(item: ItemRef): ItemRef {
	return `${item}.far` as ItemRef;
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
		// The stand-in fades in from 0.85 of the reach, so both draw there.
		const far = farReachOf(p.item, lowPower) + slack;
		const near = Math.max(0, (r - slack) * 0.85 - slack);
		if (far > slack && d2 >= near * near && d2 <= far * far) n += itemTriangles(farItem(p.item));
	}
	return n;
}
