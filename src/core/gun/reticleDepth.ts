/**
 * The gun reticle in the world, hidden by the player's own Veritech (#983,
 * David, replacing #891's keep-out box).
 *
 * Where it can go: anywhere in the play area, the screen between the HUD's
 * top bar and its bottom band (David's green box), over the Veritech too. No
 * rectangle round the craft is kept clear any more.
 *
 * How it draws: in 3D, at its aim point, depth-tested against the craft and
 * nothing else (render/reticle). When the aim point is beyond the Veritech,
 * the usual case, aiming past it into the city, the Veritech is nearer the
 * camera and hides the reticle wherever they overlap. When the aim point is
 * nearer than the machine, the reticle draws over it. Buildings and the street
 * never hide it: the world's own depth is not tested, only the craft's.
 *
 * The same for every reticle drawn over the machine: the mouse's sight in
 * Guardian and Battloid, the fighter's, the touch stick's. Engine-free;
 * render/reticle draws it, main.ts places it.
 */
import type { AimPoint } from './aim';
import { MODE_CAPS, type PlayerMode } from '../playerMode';

/** The screen's free band, normalised (-1..1 each way, y down, as the HUD's reticle). */
export interface PlayArea {
	readonly left: number;
	readonly right: number;
	readonly top: number;
	readonly bottom: number;
}

/** The HUD's edges round the play area, in CSS pixels from the canvas's top left. */
export interface HudEdges {
	/** The lowest bottom edge of the top bar (FPS, Restart, Menu); 0 for none. */
	readonly top: number;
	/** The highest top edge of the bottom band (instruments, buttons); the height for none. */
	readonly bottom: number;
}

/** A HUD element's box, CSS pixels from the canvas's top left. */
export interface HudBox {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
	/**
	 * One of the thumb column's buttons up the right edge (Fire, Transform,
	 * Battloid, Missiles, Hop, Get out, Drop), not part of the bottom band.
	 */
	readonly column?: boolean;
}

/**
 * The HUD's edges from the boxes of what is shown (main.ts measures them):
 * the top bar's lowest foot among `top` in the upper half, the bottom band's
 * highest head among `bottom` in the lower half.
 *
 * The thumb column never sets the floor (#1472). It is a stack of buttons up
 * the right edge, not a band across the screen, and on a phone in Battloid
 * its top button (Get out over Hop) sat just above mid-screen: taken as the
 * band it held every reticle, the touch stick's and the mouse's alike, above
 * the middle, so the player could look up and never back down. The band is
 * the instruments, whatever their width against the view's. The cost: the
 * reticle may pass under the column's buttons all the way up the right edge,
 * from the column's top down to the floor (x 307 to 398 of 412, y 446 down,
 * on a Pixel 7 held upright in Battloid). It takes no input; a click there is
 * the button's.
 */
export function hudEdges(
	view: { readonly width: number; readonly height: number },
	top: readonly HudBox[],
	bottom: readonly HudBox[]
): HudEdges {
	let edgeTop = 0;
	let edgeBottom = view.height;
	for (const r of top) if (r.top < view.height / 2) edgeTop = Math.max(edgeTop, r.bottom);
	for (const r of bottom) {
		if (!r.column && r.top > view.height / 2) edgeBottom = Math.min(edgeBottom, r.top);
	}
	return { top: edgeTop, bottom: edgeBottom };
}

/** A gap (CSS px) kept between the reticle's brackets and the HUD round it. */
export const HUD_GAP = 8;

/**
 * The play area (#983, the green box): the canvas between the HUD's top bar
 * and its bottom band, side to side, shrunk by the reticle's half size and a
 * gap so its brackets stay inside. A screen too short for the reticle between
 * the bands gets the line midway.
 */
export function playArea(
	view: { readonly width: number; readonly height: number },
	hud: HudEdges,
	half: number
): PlayArea {
	const w = Math.max(1, view.width);
	const h = Math.max(1, view.height);
	const inset = half + HUD_GAP;
	const nx = (px: number) => (px / w) * 2 - 1;
	const ny = (px: number) => (px / h) * 2 - 1;
	let left = nx(inset);
	let right = nx(w - inset);
	if (left > right) left = right = 0;
	let top = ny(Math.max(0, hud.top) + inset);
	let bottom = ny(Math.min(h, hud.bottom) - inset);
	if (top > bottom) top = bottom = (top + bottom) / 2;
	return { left, right, top, bottom };
}

/** A point on the screen (-1..1, y down) held inside the play area. */
export function inPlay(p: { x: number; y: number }, area: PlayArea): { x: number; y: number } {
	const x = Math.min(area.right, Math.max(area.left, p.x));
	const y = Math.min(area.bottom, Math.max(area.top, p.y));
	return x === p.x && y === p.y ? p : { x, y };
}

/**
 * How far ahead of the eye (view-space depth, metres) the reticle is drawn
 * for an aim `at` whose ray meets the world `hit` metres from the eye (null:
 * nothing in range). Nothing hit puts it `far` out, beyond the craft; never
 * past `far`, so the camera's far plane never clips it.
 */
export function reticleDepth(at: AimPoint, hit: number | null, far: number): number {
	// The ray through (x, y, 1) in view space: its length per metre of depth.
	const stretch = Math.hypot(at.x, at.y, 1);
	const depth = hit !== null && hit > 0 ? hit / stretch : far;
	return Math.min(far, Math.max(NEAREST, depth));
}

/** Nearer than this (m) the reticle is not drawn closer: the camera's near plane. */
export const NEAREST = 0.5;

/**
 * The depth test the craft's pixels apply (render/reticle): the reticle at
 * `reticle` metres shows over a pixel of the craft at `craft` metres only if
 * it is no farther. Where the craft does not cover the pixel (null) it always
 * shows: the world never hides it.
 */
export function reticleShows(reticle: number, craft: number | null): boolean {
	return craft === null || reticle <= craft;
}

/**
 * `?reticledepth=off` (#983): the debug kill switch, the 2D reticle over
 * everything as before #891, in the same play area.
 */
export function pickReticleDepth(search: string): boolean {
	const v = new URLSearchParams(search).get('reticledepth')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return v !== 'off' && v !== '0';
}

/**
 * How the reticle draws this frame (#983): `world`, in 3D behind the craft
 * where the craft is nearer; `overlay`, the HUD's 2D mark over everything
 * (the kill switch, or a screen with no stencil); `none`. The HUD shows one
 * in every mode whose `reticle` row says so (#971 S5, core/playerMode: not on
 * foot, where the use pointer is it); a gamepad shows it in Guardian and
 * Battloid (#4580), not in Fighter (ui/hud/instruments), so every mode that
 * shows one draws it in the world: one rule, not one view's.
 */
export function reticleDraw(now: {
	readonly mode: PlayerMode;
	readonly device: 'mouse' | 'gamepad' | 'touch';
	readonly depth: boolean;
}): 'world' | 'overlay' | 'none' {
	if (!MODE_CAPS[now.mode].reticle || (now.device === 'gamepad' && now.mode === 'fighter'))
		return 'none';
	return now.depth ? 'world' : 'overlay';
}
