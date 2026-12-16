/**
 * Boxes that stand on a building without being one of its parts (#1699): a
 * depot's comms mast on its roof. The world builds them once (core/world/city)
 * and tags each with its building here; the ruin's sink (core/city/ruin
 * `sinkBoxes`, `saveBoxes`) finds them in any list of the world's boxes and
 * takes them down with it, as it does the building's parts, so the craft's
 * graze, the rounds' rays and the pilot's foot world all lose them together.
 *
 * The tag is the box object's identity, set when the world is built and never
 * changed: no run state. Engine-free.
 */
import type { Box } from '../collision/proxy';

const OWNER = new WeakMap<Box, number>();

/** Tags `boxes` as standing on building `id`. */
export function ownFittings(id: number, boxes: readonly Box[]): void {
	for (const b of boxes) OWNER.set(b, id);
}

/** The building a box stands on as a fitting, or undefined for any other box. */
export function fittingOwner(b: Box): number | undefined {
	return OWNER.get(b);
}

const found = new WeakMap<readonly Box[], ReadonlyMap<number, readonly Box[]>>();

/** Building `id`'s fittings in `boxes`, in their order: found once per list and kept. */
export function fittingBoxes(boxes: readonly Box[], id: number): readonly Box[] {
	let by = found.get(boxes);
	if (!by) {
		const m = new Map<number, Box[]>();
		for (const b of boxes) {
			const owner = OWNER.get(b);
			if (owner === undefined) continue;
			const list = m.get(owner);
			if (list) list.push(b);
			else m.set(owner, [b]);
		}
		found.set(boxes, (by = m));
	}
	return by.get(id) ?? [];
}

/**
 * Where a fitting goes once its building falls: far under the hold's floor
 * and a centimetre across, so no graze, ray or step ever reaches it.
 * `restoreBoxes` puts it back on a new run.
 */
export const GONE_Y = -10000;
