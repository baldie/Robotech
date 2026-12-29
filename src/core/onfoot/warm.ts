/**
 * Work done ahead of the pilot on foot (#675), so walking into a building
 * never stalls on it. On walking in, the building's offices on the pilot's
 * floor (#317: drawn, and walked into, core/onfoot/world) and its
 * protoculture (#361) were worked out there and then, all at once: on a
 * phone, a frame of several hundred milliseconds. Here the buildings the
 * stream holds near the pilot have them worked out a slice a frame, nearest
 * first, in what is left of the frame's few milliseconds once the insides are
 * streamed. The same offices and the same pickups: only when they are worked out changes.
 *
 * On Earth (#3800) every house held has it done, the player on foot or riding
 * (render/city/allInsides): a missile or a beam that goes in at an open doorway
 * down the street meets the furniture there, and planned it all in that step.
 * Every floor of them (#3810): the armour jumps, and looks up from the street.
 * Engine-free.
 */
import type { Interior } from '../city/interior';
import { officePlanned, planOfficeWithin } from '../city/office';
import { planShopFitWithin, shopFitPlanned } from '../city/shopFit';
import type { InteriorStream } from '../city/stream';
import type { Protoculture } from './protoculture';

/** Metres on plan from the pilot to a held building's lot, within which its work is done ahead. */
export const WARM_REACH = 30;

/**
 * The floors whose offices the pilot at `y` would walk into (core/onfoot/world
 * `near`, asked for 2 m under the feet to 5 m over): those first, the one
 * under the feet first of all.
 */
function floorsAt(inside: Interior, y: number): number[] {
	return inside.floors
		.map((f, k) => ({ k, f }))
		.filter(({ f }) => f.y - 0.5 <= y + 5 && f.ceiling + 0.5 >= y - 2)
		.sort((p, q) => Math.abs(p.f.y - y) - Math.abs(q.f.y - y) || p.k - q.k)
		.map(({ k }) => k);
}

/** The floors `floorsAt` leaves out: those higher and lower than the pilot meets. */
function floorsAway(inside: Interior, y: number): number[] {
	const at = floorsAt(inside, y);
	return inside.floors.map((_, k) => k).filter((k) => !at.includes(k));
}

/**
 * One frame's work ahead from the pilot's feet at (x, y, z), within
 * `budgetMs`: at least one slice if any is waiting and the budget is not
 * spent. With `everyFloor`, the floors away from the pilot's own height follow
 * once every house has its near ones. Returns the slices run.
 */
export function warmAround(
	stream: Pick<InteriorStream, 'held' | 'peek' | 'lotDistance'>,
	protoculture: Pick<Protoculture, 'warm' | 'known'> | null,
	x: number,
	y: number,
	z: number,
	budgetMs: number,
	{
		offices = false,
		reach = WARM_REACH,
		everyFloor = false,
		// eslint-disable-next-line robotech/no-wall-clock -- a wall-clock work budget spread over frames, by design; the sim clock would change how much is built per frame
		now = () => performance.now()
	}: { offices?: boolean; reach?: number; everyFloor?: boolean; now?: () => number } = {}
): number {
	if (budgetMs <= 0 || (!offices && !protoculture)) return 0;
	const near = stream
		.held()
		.map((id) => ({ id, d: stream.lotDistance(id, x, z) }))
		.filter((n) => n.d <= reach)
		.sort((p, q) => p.d - q.d || p.id - q.id);
	const t0 = now();
	let slices = 0;
	const spent = () => slices > 0 && now() - t0 >= budgetMs;
	/** Plans these floors, a slice at a time: false once the budget is spent with some left. */
	const plan = (inside: Interior, floors: readonly number[]): boolean => {
		for (const k of floors) {
			// A floor's plan itself a slice at a time (#795): the rest next frame. Then its shop's fixtures (#3162).
			if (!officePlanned(inside, k)) {
				if (spent()) return false;
				slices++;
				if (!planOfficeWithin(inside, k, t0 + budgetMs, now)) return false;
			}
			if (!shopFitPlanned(inside, k)) {
				if (spent()) return false;
				slices++;
				if (!planShopFitWithin(inside, k, t0 + budgetMs, now)) return false;
			}
		}
		return true;
	};
	for (const { id } of near) {
		const inside = stream.peek(id);
		if (!inside) continue;
		if (offices && !plan(inside, floorsAt(inside, y))) return slices;
		if (protoculture && !protoculture.known(id)) {
			if (spent()) return slices;
			const left = Math.max(budgetMs - (now() - t0), 0);
			protoculture.warm(id, inside, left, now);
			slices++;
		}
	}
	if (offices && everyFloor)
		for (const { id } of near) {
			const inside = stream.peek(id);
			if (inside && !plan(inside, floorsAway(inside, y))) return slices;
		}
	return slices;
}
