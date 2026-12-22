/**
 * Every cutscene's eye kept inside the hold (#1126). David, 2026-12-12: "make
 * sure the cutscenes don't push the camera outside of the hull". Each cut
 * (Minmei's cassette #450, a raid #834, the Destroid strike #1030) builds its
 * own eye and hands it to `shotView`; nothing held it to the hold the chase
 * camera keeps inside (#954), so a stand chosen off the street's layout could
 * sit past a wall, above the girders, or under the street, and the frame
 * showed space and the hull from outside.
 *
 * So the clip is one place, where main.ts picks the cut camera: any eye with
 * less than the lens's clearance (`HOLD_CLEARANCE.craft`, hull.ts) is pulled
 * in along its line toward its target, to the first spot that keeps it, and
 * the target stays where it was, so the shot still frames its subject. Where
 * no spot on that line keeps the clearance (a target in the wall, the raid's
 * hole), the eye is pushed square off the face as the chase camera's is. A
 * fourth cutscene gets this by going through the same pick.
 *
 * Engine-free. Off with the boom clip's kill switch, `?camclip=off`.
 */
import type { ChaseView } from './chase';
import { keepInHull, type HullVolume } from './hull';
import type { Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';

/** Samples along the eye-to-target line, then halvings of the step that found the hold. */
const PULL_STEPS = 64;
const PULL_HALVINGS = 24;

const along = (a: Vec3, b: Vec3, t: number): Vec3 => ({
	x: a.x + (b.x - a.x) * t,
	y: a.y + (b.y - a.y) * t,
	z: a.z + (b.z - a.z) * t
});

/**
 * The first point from `eye` toward `target` with `clearance` inside
 * `volume`, or null when none on the line has it. Sampled, then bisected, so
 * a thin slab of hold (the tunnel's air under the street) is not stepped over.
 */
function pullToward(volume: HullVolume, eye: Vec3, target: Vec3, clearance: number): Vec3 | null {
	let lo = 0;
	let hi = -1;
	for (let i = 1; i <= PULL_STEPS; i++) {
		const t = i / PULL_STEPS;
		if (volume.depth(along(eye, target, t)) >= clearance) {
			hi = t;
			lo = (i - 1) / PULL_STEPS;
			break;
		}
	}
	if (hi < 0) return null;
	for (let i = 0; i < PULL_HALVINGS; i++) {
		const mid = (lo + hi) / 2;
		if (volume.depth(along(eye, target, mid)) >= clearance) hi = mid;
		else lo = mid;
	}
	return along(eye, target, hi);
}

/**
 * A cut camera with its eye inside the hold (#1126): untouched when the eye
 * already keeps `clearance`; else pulled toward the target, or pushed off the
 * nearest face (hull.ts keepInHull) when the line holds no such spot. The
 * target and up are the shot's own; the boom turns to look from the new eye.
 */
export function keepCutInHull<V extends ChaseView>(
	view: V,
	volume: HullVolume,
	clearance: number
): V {
	if (volume.depth(view.eye) >= clearance) return view;
	const pulled = pullToward(volume, view.eye, view.target, clearance) ?? view.eye;
	const eye = keepInHull({ ...view, eye: pulled }, volume, clearance).eye;
	const d = { x: view.target.x - eye.x, y: view.target.y - eye.y, z: view.target.z - eye.z };
	const boomOrientation = Math.hypot(d.x, d.y, d.z) > 1e-6 ? lookRotation(d) : view.boomOrientation;
	return { ...view, eye, boomOrientation };
}
