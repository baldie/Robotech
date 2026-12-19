/**
 * Where a foe's rounds leave its model (#1331, split from #1289; the pattern
 * of #1282's Destroid MUZZLES). One table, read by guide/roam `muzzleOf`: every
 * round's `from`, so its tracer and muzzle flash (main.ts draws the flash at
 * each round's `from`) start on the gun, not at the foe's centre.
 *
 * Offsets are measured on the model as Babylon loads it (glTF x mirrored),
 * not by eye, and turned into the flight frame by the craft's alignment, as
 * craft.ts turns its nozzles. Swapping a model (#1289) is new offsets here.
 */
import { CRAFTS } from '../craft';
import { add, rotateVector, type Quat, type Vec3 } from '../math';
import type { FoeModelId } from './pods';

/**
 * The Female Power Armor, the Queadluun-Rau (`public/assets/meltrandi`, the
 * boss): its forearm guns (Canon.md). As loaded it stands upright facing +Z,
 * arms out and reaching forward; each forearm's front end, the mean of its
 * frontmost 2% of vertices with |x| > 5.5, is at the point below. The scan
 * is near symmetric, not exactly, so each side keeps its own. Right (+x) first.
 */
const QUEADLUUN_FOREARMS: readonly Vec3[] = [
	{ x: 7.26, y: 2.86, z: 4.97 },
	{ x: -7.08, y: 2.85, z: 5.01 }
];

/**
 * Miriya's Queadluun-Rau (#1289, kit `queadluun`): the mouths of the
 * tri-barrel pulse gun under each forearm (Canon.md, #411), the mean of each
 * barrel's frontmost tenth of vertices, averaged over its three barrels, on
 * her baked figure with x mirrored as Babylon loads it, less her hang (core
 * foes/pods `hang`, the boss's 8.4 m), so about her pivot. She is not
 * mirrored: her left arm (+x here) reaches further in and forward. Right (+x) first.
 */
const MIRIYA_FOREARMS: readonly Vec3[] = [
	{ x: 3.35, y: -3.32, z: 4.36 },
	{ x: -5.2, y: -3.17, z: 3.08 }
];

/**
 * The Torrak siege walker's one eye (#1836, kit `torrak`): the red lens in
 * the front of its chest, the mean of the baked figure's red-mapped vertices
 * on its centre line (0.03, 11.67, 5.0 over its soles) brought out to the
 * lens's face (5.37 m forward), less its stand (core/foes/pods, 11.1 m), so
 * about its body's centre. On its centre line, so the mirror does not move it.
 */
const TORRAK_EYE: readonly Vec3[] = [{ x: 0, y: 0.57, z: 5.37 }];

/**
 * The Male Power Armor's gun (#2047, kit `sd_macross`): the mouth of the gun
 * held forward in its left hand, the mean of the gun's frontmost tenth of
 * vertices (-5.25, 5.36, 6.38 over its soles on the baked figure), x mirrored
 * as Babylon loads it, less its stand (core/foes/pods, 10.5 m), so about its
 * body's centre.
 */
const BATTLESUIT_GUN: readonly Vec3[] = [{ x: 5.25, y: -5.14, z: 6.38 }];

/** Each model's muzzles as loaded, and the craft alignment that turns it into flight. */
const MEASURED: Partial<
	Record<FoeModelId, { readonly at: readonly Vec3[]; readonly align: Quat }>
> = {
	queadluun: { at: QUEADLUUN_FOREARMS, align: CRAFTS.queadluun.alignment },
	// Her figure stands as it flies: no turn.
	miriya: { at: MIRIYA_FOREARMS, align: { x: 0, y: 0, z: 0, w: 1 } },
	// A walker, upright as it stands: no turn.
	torrak: { at: TORRAK_EYE, align: { x: 0, y: 0, z: 0, w: 1 } },
	battlesuit: { at: BATTLESUIT_GUN, align: { x: 0, y: 0, z: 0, w: 1 } }
};

/**
 * Each foe model's muzzles in its flight frame (nose +Z, up +Y, about its
 * pivot): where the turned model's guns are. A model without an entry
 * (the pods, until theirs are measured) is absent and fires from its old point.
 */
export const FOE_MUZZLES: Readonly<Partial<Record<FoeModelId, readonly Vec3[]>>> =
	Object.fromEntries(
		Object.entries(MEASURED).map(([id, m]) => [id, m.at.map((p) => rotateVector(m.align, p))])
	);

/**
 * The green Rau's forearm guns as it is drawn (#2045, core/foes/rauRig): the
 * model turned by its own attitude, pitched then banked, in place of the
 * fixed flying pitch, so its rounds leave the guns where they are. Its arms
 * are held steady on the gun while it fires, so the body's turn is the guns'.
 */
export function rauMuzzles(attitude: { readonly pitch: number; readonly roll: number }): Vec3[] {
	const p = attitude.pitch / 2;
	const r = attitude.roll / 2;
	// Roll about z after pitch about x: (0, 0, sin r, cos r) * (sin p, 0, 0, cos p).
	const turn: Quat = {
		x: Math.cos(r) * Math.sin(p),
		y: Math.sin(r) * Math.sin(p),
		z: Math.sin(r) * Math.cos(p),
		w: Math.cos(r) * Math.cos(p)
	};
	return QUEADLUUN_FOREARMS.map((at) => rotateVector(turn, at));
}

/** The `k`th of `muzzles` (wrapping) on a foe at `position` turned to `orientation`, in the world. */
export function muzzleAt(
	position: Vec3,
	orientation: Quat,
	muzzles: readonly Vec3[],
	k: number
): Vec3 {
	const n = muzzles.length;
	return add(position, rotateVector(orientation, muzzles[((k % n) + n) % n]!));
}
