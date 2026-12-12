/**
 * The space battle seen from Macross City (#1013). David: "the outside battle
 * sits low, it should be higher up where the player can more easily see it."
 *
 * The battle is a camera-relative shell (render/battle), its bow front centred
 * on the horizon at +x, which is where the city's window wall faces. From the
 * street that puts it behind the skyline. Inside the city the whole battle is
 * tilted up about the world's z axis, so its centre line aims at a band of the
 * window wall above every roof (`AIM_Y`) as seen from the eye this frame: the
 * street, each Veritech mode, the rooftops, the footbridges. A fixed lift could
 * not do that: from the far end of the hold the window is a thin strip low in
 * the view; from the esplanade it fills it.
 *
 * Taste call (taste:silhouettes): the aim height and the clamp are guesses,
 * not yet seen by David. `?skybattle=low` is the placement before #1013.
 */
import { AIRSPACE, CITY, WINDOW_DEPTH } from './layout';

export type SkyBattle = 'high' | 'low';

/** `?skybattle=low` keeps the battle on the horizon as before #1013; anything else raises it. */
export function pickSkyBattle(search: string): SkyBattle {
	const raw = new URLSearchParams(search).get('skybattle')?.trim().toLowerCase();
	return raw === 'low' ? 'low' : 'high';
}

const DEG = Math.PI / 180;

/** The tallest roof any city may have, clutter included (layout MAX_TOP). */
export const SKYLINE_TOP = CITY.ceiling - CITY.girderDepth - AIRSPACE;

export const SKY_BATTLE = {
	/**
	 * Where on the window wall the battle's centre line aims, metres above the
	 * street: a third of the way up the clear band between the tallest roof
	 * (SKYLINE_TOP, 202 m) and the girders (422 m). The front's ships and fire
	 * reach about 8 degrees below its centre, so aiming lower sinks them into
	 * the roofs from the street; higher loses the top under the ceiling.
	 */
	aimY: 290,
	/** Never tipped further than this: close to the glass it would go overhead, out of a level view. */
	max: 30 * DEG,
	/** Nor down further than this, from up under the ceiling (the arrival's way in). */
	min: -10 * DEG,
	/** Seconds for the tilt to close most of a gap (a cut, a respawn), so it never jumps. */
	ease: 0.5
} as const;

/** The window's glass face: where a line of sight leaves the hold. */
const GLASS_X = CITY.x1 - WINDOW_DEPTH;
/** Nearer the glass than this, the aim stops steepening. */
const NEAREST = 20;

/**
 * How far to tilt the battle up, radians about +z (+x toward +y), for an eye
 * in the city's frame: its centre line then meets the window wall at `aimY`.
 */
export function battleTilt(eye: { readonly x: number; readonly y: number }): number {
	const run = Math.max(GLASS_X - eye.x, NEAREST);
	const angle = Math.atan2(SKY_BATTLE.aimY - eye.y, run);
	return Math.min(SKY_BATTLE.max, Math.max(SKY_BATTLE.min, angle));
}

/** The tilt eased toward `target` over `dt` seconds; a first frame (`current` null) takes it at once. */
export function easeTilt(current: number | null, target: number, dt: number): number {
	if (current === null) return target;
	const k = 1 - Math.exp(-Math.max(0, dt) / SKY_BATTLE.ease);
	return current + (target - current) * k;
}
