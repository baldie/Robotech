// What the cells' test and its sweep share (#3317): what a canister is hidden in.
import { reachOf } from '../collision/reach';
import type { Vec3 } from '../math';
import { LAYER } from '../world/layers';
import type { World } from '../world/world';

/** What of `world`'s street dressing (a crate, a planter) takes the ground at `at`, by its name. */
export function hiddenIn(world: World, at: Vec3): string[] {
	return world.boxes.flatMap(({ box: b, layers, placement }) => {
		if (!(layers & LAYER.DRESSING)) return [];
		if (b.center.y - b.half.y > at.y + 0.5 || b.center.y + b.half.y < at.y + 0.05) return [];
		const r = reachOf(b);
		const over = Math.abs(at.x - b.center.x) < r.x && Math.abs(at.z - b.center.z) < r.z;
		return over ? [placement?.item ?? 'dressing'] : [];
	});
}
