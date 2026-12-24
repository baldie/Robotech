/**
 * A smoke kind's few slots, shared by the buildings that smoke
 * (core/smoke/ruinSmoke, core/smoke/stageSmoke). Engine-free.
 */
import type { Vec3 } from '../math';
import type { Emitter } from './system';

export interface Slot {
	readonly emitters: readonly Emitter[];
	/** The building it smokes for; -1 when it is free. */
	building: number;
	/** When it was last taken: kept once it is let go. */
	since: number;
	spots: readonly Vec3[];
}

/**
 * The slot a new building takes: a free one if there is any, and only when all
 * are taken the oldest's (#2923). Of several free, the one taken longest ago,
 * whose last puffs are likeliest gone.
 */
export function slotFor(list: readonly Slot[]): Slot {
	let best = list[0]!;
	for (const s of list) {
		const free = s.building < 0;
		const bestFree = best.building < 0;
		if (free === bestFree ? s.since < best.since : free) best = s;
	}
	return best;
}
