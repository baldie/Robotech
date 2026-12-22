/**
 * The repair kit's model (#756): David's "Toolbox Photoscan LOWPOLY" (kit
 * `repairkit`, tools/assets/kits.ts) on the depots' racks and in the pilot's
 * hand, in place of #446's code box. `?repairkit=old` is the kill switch.
 *
 * The lobbies' triangle cap is small (core/city/stream LOBBIES, 2,000 on a
 * desktop) and the depots' fittings come out of it, so one kit model is drawn
 * at a time: the one in the pilot's hand, or else the nearest standing rack's
 * within reach. A rack while a kit is carried shows none, as the radar marks
 * none then (main.ts): one at a time (#620).
 */
import type { Vec3 } from '../math';

export const KIT_MODEL = {
	/** Metres within which the nearest rack's kit is drawn: a 56 cm box, sub-pixel past it. */
	reach: 80
} as const;

/** `?repairkit=old`: #446's code box. Anything else, the model. */
export function pickRepairKit(search: string): 'model' | 'old' {
	return new URLSearchParams(search).get('repairkit')?.trim().toLowerCase() === 'old'
		? 'old'
		: 'model';
}

/**
 * The rack whose kit model is drawn: the nearest standing one within reach of
 * the eye, or -1 (none in reach, or a kit already in the pilot's hand).
 */
export function modelRack(
	racks: readonly Vec3[],
	standing: readonly boolean[],
	eye: Vec3,
	carrying: boolean
): number {
	if (carrying) return -1;
	let best = -1,
		bestD2 = KIT_MODEL.reach ** 2;
	racks.forEach((r, i) => {
		if (!standing[i]) return;
		const dx = r.x - eye.x,
			dy = r.y - eye.y,
			dz = r.z - eye.z;
		const d2 = dx * dx + dy * dy + dz * dz;
		if (d2 <= bestD2) {
			best = i;
			bestD2 = d2;
		}
	});
	return best;
}

/**
 * Which racks draw a kit this frame (#925), in either look. A rack holds one
 * kit: none is drawn on a rack that has fallen or whose kit is out
 * (`stocked` false: in a hand, or lying dropped), and none on any rack while
 * the pilot carries one (one at a time, #620). The code box (`old`, or the
 * model not loaded yet) stands on every other rack; the model only on the
 * nearest of them within reach of the eye (`modelRack`).
 */
export function rackKits(
	racks: readonly Vec3[],
	standing: readonly boolean[],
	stocked: readonly boolean[],
	eye: Vec3,
	carrying: boolean,
	look: 'model' | 'old'
): boolean[] {
	const full = racks.map((_, i) => !carrying && !!standing[i] && stocked[i] !== false);
	if (look === 'old') return full;
	const i = modelRack(racks, full, eye, carrying);
	return racks.map((_, k) => k === i);
}
