/**
 * The punch-in cut (#1483): a Battloid reaching in for a window doll
 * (city/windowDolls) plays a short cut from inside the room. David,
 * 2026-12-14: "the camera is inside and behind the doll and it sees the punch
 * come through and the doll grabbed and pulled out." About two seconds, on
 * every window grab (there are only one or two a run), and any press skips it
 * (core/run `watchWindowCut`: the reach is finished there and then, the glass
 * broken and the doll taken).
 *
 * The cut is core state on the fixed tick (`Run.windowCut`): when it started
 * and what it frames. The world holds still under it as under the other cuts
 * (core/run `frozen`), the reach alone playing on. The eye is the doll's
 * (`WindowDoll.eye`, worked out with the doll), and main.ts keeps it in the
 * hold (#1126) as every cut's.
 *
 * Whether a world plays cut scenes at all is one check, `playsCutScenes`:
 * multiplayer will play none (#1599). Engine-free.
 */
import { windowGlints, type WindowDoll, type WindowSpot } from '../city/windowDolls';
import { clamp, smoothstep, type Quat, type Vec3 } from '../math';
import type { DollOpen } from '../onfoot/protoculture';

/* Pacing guesses (taste:pacing, #1483): about two seconds, not yet seen by David. */
export const WINDOW_CUT = {
	/** The whole cut (ms): the reach (guardian/reach `reachMs`, 1.6 s) and a beat on the empty window. */
	ms: 2000,
	/** The eye eases this far (m) toward the window over the cut: a slow push. */
	push: 0.35,
	/** It looks at the glass this high over the doll's floor (m): the doll low in frame, the window round it. */
	look: 1.5,
	/**
	 * The lens's near plane through the cut (m): the room is a few metres
	 * across, the doll under two from the eye, where the chase lens's 2.5 m
	 * would cut them away. View only; back to the lens's own after.
	 */
	near: 0.25,
	/**
	 * Lateral offset (m) from the Battloid's center to its left shoulder (#2174):
	 * shifting the craft this far to its right lines the left shoulder up with the
	 * window center so the free left arm reaches through and the right gun arm stays
	 * outside and clear of the interior shot.
	 */
	shoulderSide: 2.2,
	/** Stand-off range (m) out from the window pane during the reach-in (#2174). */
	standOffMin: 7.0,
	standOffMax: 8.5
} as const;

export type WindowCutTuning = { readonly [K in keyof typeof WINDOW_CUT]: number };

/** A punch-in cut under way: when it started (the run's clock), and what it frames. Plain data. */
export interface WindowCut {
	/** The window doll's id: the pickup the reach is for. */
	readonly doll: string;
	/** The run's clock (ms) when the reach began. */
	readonly at: number;
	/** The eye's stand: inside, behind the doll. */
	readonly eye: Vec3;
	/** The pane the fist comes through. */
	readonly window: WindowSpot;
	/** The doll's floor (m): what the eye looks at is reckoned from it. */
	readonly floor: number;
}

/**
 * Whether this world plays cut scenes (#1599): the one check the cuts ask.
 * Single player does; a world that says `cutScenes: false` (multiplayer, to
 * come) plays none, and the moment plays out in the player's own camera.
 */
export function playsCutScenes(rules: { readonly cutScenes?: boolean }): boolean {
	return rules.cutScenes !== false;
}

/** The cut for doll `d`, starting at `clock`. */
export function startWindowCut(d: WindowDoll, clock: number): WindowCut {
	return { doll: d.id, at: clock, eye: d.eye, window: d.window, floor: d.y };
}

/**
 * Aligns the Battloid to face straight into a window doll's pane with its left
 * shoulder lined up on the opening (#2174), so the free left arm reaches cleanly
 * through the window and the right gun arm / GU-11 pod stays outside and clear
 * of the interior shot regardless of approach angle.
 */
export function alignWindowReach(
	w: WindowSpot,
	position: Vec3,
	t: WindowCutTuning = WINDOW_CUT
): { position: Vec3; orientation: Quat } {
	const len = Math.hypot(w.out[0], w.out[1]) || 1;
	const ox = w.out[0] / len;
	const oz = w.out[1] / len;
	const fx = -ox;
	const fz = -oz;
	const yaw = Math.atan2(fx, fz);
	const orientation: Quat = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
	// Battloid's right on the ground plane (left-handed Y-up): forward = (fx,0,fz) => right = (fz,0,-fx).
	const rx = fz;
	const rz = -fx;
	const raw = (position.x - w.x) * ox + (position.z - w.z) * oz;
	const standOff = clamp(raw, t.standOffMin, t.standOffMax);
	return {
		position: {
			x: w.x + ox * standOff + rx * t.shoulderSide,
			y: position.y,
			z: w.z + oz * standOff + rz * t.shoulderSide
		},
		orientation
	};
}

/** Whether the cut holds the player at `clock`: started, and not yet over. */
export function windowCutOn(
	cut: WindowCut | null | undefined,
	clock: number,
	t: WindowCutTuning = WINDOW_CUT
): cut is WindowCut {
	return !!cut && clock >= cut.at && clock < cut.at + t.ms;
}

/**
 * The cut's camera at `clock`: from the eye behind the doll, out at its
 * window, easing in a little. Null outside the cut.
 */
export function windowCutView(
	cut: WindowCut | null | undefined,
	clock: number,
	t: WindowCutTuning = WINDOW_CUT
): { eye: Vec3; target: Vec3 } | null {
	if (!windowCutOn(cut, clock, t)) return null;
	const w = cut.window;
	// On the glass straight out from the eye, a little under the eye: the doll low in frame.
	const into = (cut.eye.x - w.x) * w.out[0] + (cut.eye.z - w.z) * w.out[1];
	const target = {
		x: cut.eye.x - w.out[0] * into,
		y: cut.floor + t.look,
		z: cut.eye.z - w.out[1] * into
	};
	const k = smoothstep(0, t.ms, clock - cut.at) * t.push;
	const dx = target.x - cut.eye.x,
		dy = target.y - cut.eye.y,
		dz = target.z - cut.eye.z;
	const len = Math.hypot(dx, dy, dz) || 1;
	return {
		eye: {
			x: cut.eye.x + (dx / len) * k,
			y: cut.eye.y + (dy / len) * k,
			z: cut.eye.z + (dz / len) * k
		},
		target
	};
}

/**
 * The window glints to draw now (#1483): the dolls still behind their glass,
 * to the player in the Veritech in any form, none to the pilot on foot.
 * What render/city/windowGlintView reads. The doll a reach is going in for
 * has its punch instead.
 */
export function glintsNow(
	run: {
		readonly foot: unknown;
		readonly mode?: { readonly reach?: { readonly target: { readonly id: string } } } | null;
	},
	rules: {
		readonly reach?: { readonly windows?: (open: DollOpen) => readonly WindowDoll[] } | null;
	},
	open: DollOpen
): Vec3[] {
	// Not the one the hand is going in for: its moment is the punch.
	const reaching = run.mode?.reach?.target.id;
	const dolls = (rules.reach?.windows?.(open) ?? []).filter((d) => d.id !== reaching);
	return windowGlints(dolls, new Set(), !!run.foot);
}

/**
 * The window dolls to draw in their rooms now (#1483): the ones still to
 * take, while in the Veritech. On foot the building's own pickups draw them.
 */
export function dollsShown(
	run: { readonly foot: unknown },
	rules: {
		readonly reach?: { readonly windows?: (open: DollOpen) => readonly WindowDoll[] } | null;
	},
	open: DollOpen
): readonly WindowDoll[] {
	return run.foot ? [] : (rules.reach?.windows?.(open) ?? []);
}
