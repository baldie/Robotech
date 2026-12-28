/**
 * The office furniture (#317) as something the pilot on foot (#222) runs into
 * (#374): one upright box per piece that stands on the floor, from the same
 * placements the office view draws (core/city/office furnishOfficeFloor, or its wreck: core/city/wreck), so
 * what is drawn is what stops you. Engine-free.
 */
import type { Box } from '../collision/proxy';
import { bodyMiddle, type Placement } from '../city/dressing';
import type { Floor } from '../city/interior';
import { isShell, itemSize } from '../city/kits';
import { officeFloor } from '../city/wreck';
import { planOfficeWithin } from '../city/office';
import { planShopFitWithin, shopFitOf } from '../city/shopFit';
import type { Interior } from '../city/interior';

/** Pieces up on a desk or hung on a wall start higher than this over the floor (m). */
const ON_FLOOR = 0.3;
/** Shorter pieces are litter, flat rugs and things underfoot: not worth a box. */
const MIN_HEIGHT = 0.25;
/** Smaller than this on plan (m²) is a bin or a plant pot: stepped round, not stopped by. */
const MIN_AREA = 0.12;
/** Every box stands at least this tall (m): a low table is a thing to walk round, not to step onto. */
const MIN_BODY = 0.6;
/** A little off each side (m): a sliding body does not catch on a corner by a centimetre. */
const EASE = 0.02;

/** The box a piece takes, or null for one the pilot walks over or past. */
export function boxOf(p: Placement, floor: Floor): Box | null {
	// A wall panel or a floor tile (#1313): the walls and floor behind them already stop him.
	if (isShell(p.item)) return null;
	if (p.y - floor.y > ON_FLOOR) return null;
	const [w, standing, deep] = itemSize(p.item);
	// Knocked over (#531): it lies on its front, as tall as it was deep and as deep as it was tall.
	const lying = !!p.tip && Math.abs(Math.sin(p.tip)) > 0.5;
	const h = lying ? deep : standing,
		d = lying ? standing : deep;
	if (h < MIN_HEIGHT || w * d * p.scale * p.scale < MIN_AREA) return null;
	const hy = Math.max(h * p.scale, MIN_BODY) / 2;
	const s = Math.sin(p.yaw / 2),
		c = Math.cos(p.yaw / 2);
	// On the piece as it is drawn (#1695): a lying one runs on from its origin by its height.
	const mid = bodyMiddle(p, standing);
	return {
		center: { x: mid.x, y: p.y + hy, z: mid.z },
		half: {
			x: Math.max((w * p.scale) / 2 - EASE, 0.02),
			y: hy,
			z: Math.max((d * p.scale) / 2 - EASE, 0.02)
		},
		orientation: { x: 0, y: s, z: 0, w: c }
	};
}

/** A floor's furniture boxes: wrecked (#531) when the building is badly hurt. */
export function furnitureBoxes(inside: Interior, k: number, wrecked = false): Box[] {
	const floor = inside.floors[k]!;
	const out: Box[] = [];
	// The shop units' fixtures (#1218) stand as they are, wrecked or not.
	for (const p of [...officeFloor(inside, k, wrecked), ...shopFitOf(inside, k)]) {
		const b = boxOf(p, floor);
		if (b) out.push(b);
	}
	return out;
}

/** Plans what stands on floor `k` a slice a `next()` (#3569): `furnitureBoxes` then costs next to nothing, and gives what it gives at once. */
export function* planFurniture(inside: Interior, k: number): Generator<void, void, void> {
	while (!planOfficeWithin(inside, k, -Infinity)) yield;
	while (!planShopFitWithin(inside, k, -Infinity)) yield;
}
