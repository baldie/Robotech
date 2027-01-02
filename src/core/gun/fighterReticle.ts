/**
 * Where the Fighter's aim brackets sit in the world (#4581): on the gun's real
 * line (`fighterAim` in `./gun`), ranged to whatever wall or live foe lies ahead
 * along the nose, then projected through the frame's rendered camera (`drawn`).
 *
 * Engine-free; main.ts places the world reticle and 2D HUD fallback from it.
 */
import { allFoes } from '../body/foes';
import type { ChaseView } from '../camera/chase';
import { scoutOut } from '../drive/armourStep';
import { scoutBody } from '../earth/scout';
import type { FlightState } from '../flight/model';
import { roundEnd, type Windows } from '../guide/glassRounds';
import { leadAlive } from '../guide/lead';
import { add, cross, dot, length, scale, sub, type Vec3 } from '../math';
import type { Run } from '../run';
import { ray, rayDistance, type Occluders } from '../world/occlusion';
import type { AimPoint } from './aim';
import { fighterAim, GUN } from './gun';

/**
 * Ranging constants for the Fighter's aim brackets (#4581):
 * - `defaultRange`: open-sky range (m) when no wall or foe lies ahead (~51% up
 *   in level flight, ~81% in a hard pull).
 * - `minRange`: floor (m) so a point-blank target or wall never pulls the mark
 *   down onto the jet's nose.
 * - `coneDeg`: forward half-cone (degrees off nose) within which a visible foe
 *   ranges the sight so rounds hit dead centre at 100, 300 and 600 m without
 *   pulling the brackets off `fighterAim`.
 */
export const FIGHTER_RETICLE = {
	defaultRange: 300,
	minRange: 45,
	coneDeg: 35
} as const;

export interface FighterReticleWorld {
	readonly occluders: Occluders | null;
	readonly targets?: readonly Vec3[];
	readonly windows?: Windows | null;
	readonly maxRange?: number;
}

export interface FighterReticle {
	readonly point: Vec3;
	readonly aim: AimPoint;
	readonly depth: number;
}

const unit = (v: Vec3): Vec3 => {
	const n = Math.hypot(v.x, v.y, v.z) || 1;
	return { x: v.x / n, y: v.y / n, z: v.z / n };
};

const openWindows = (windows: Windows | null | undefined): Windows | null =>
	windows && windows.broken.size > 0 ? windows : null;

function wallDistance(
	occluders: Occluders | null,
	windows: Windows | null | undefined,
	origin: Vec3,
	direction: Vec3,
	maxRange: number
): number | null {
	if (!occluders) return null;
	const open = openWindows(windows);
	if (!open) return rayDistance(occluders, origin, direction, maxRange, 'playerRound');
	const to = add(origin, scale(direction, maxRange));
	const end = roundEnd(occluders, origin, to, 'playerRound', open);
	return end.reached ? null : length(sub(end.point, origin));
}

function targetClear(
	occluders: Occluders | null,
	windows: Windows | null | undefined,
	origin: Vec3,
	target: Vec3
): boolean {
	if (!occluders) return true;
	const open = openWindows(windows);
	if (!open) return ray(occluders, origin, target, 'playerRound', { short: 0.5 }) === null;
	const span = sub(target, origin);
	const total = length(span);
	if (total <= 0.5) return true;
	const to = add(origin, scale(span, (total - 0.5) / total));
	return roundEnd(occluders, origin, to, 'playerRound', open).reached;
}

/**
 * Projects a world point `world` into view-space tangents (`aim`) and view
 * depth (`depth`, metres ahead of the eye) for a camera at `view.eye` looking
 * at `view.target` with up vector `view.up` (#4581). Handles rolled, banked,
 * inverted and looping views. Null when behind the camera.
 */
export function worldAim(
	view: Pick<ChaseView, 'eye' | 'target' | 'up'>,
	world: Vec3
): { readonly aim: AimPoint; readonly depth: number } | null {
	const forward = unit(sub(view.target, view.eye));
	const rawRight = cross(view.up, forward);
	const rightLen = Math.hypot(rawRight.x, rawRight.y, rawRight.z);
	if (rightLen <= 1e-6) return null;
	const right = {
		x: rawRight.x / rightLen,
		y: rawRight.y / rightLen,
		z: rawRight.z / rightLen
	};
	const up = cross(forward, right);
	const rel = sub(world, view.eye);
	const depth = dot(rel, forward);
	if (depth <= 1e-6) return null;
	return {
		aim: { x: dot(rel, right) / depth, y: dot(rel, up) / depth },
		depth
	};
}

/**
 * The 3D point on `fighterAim(pose)` where the Fighter's brackets sit (#4581).
 * Strictly on the gun's ray (`origin + direction * range`); never pulls off
 * line toward a target (#1032).
 */
export function fighterReticlePoint(pose: FlightState, world: FighterReticleWorld): Vec3 {
	const { origin, direction } = fighterAim(pose);
	const maxRange = world.maxRange ?? GUN.range;
	const wall = wallDistance(world.occluders, world.windows, origin, direction, maxRange);
	const limit = wall ?? maxRange;

	let bestCos = Math.cos((FIGHTER_RETICLE.coneDeg * Math.PI) / 180);
	let bestAlong: number | null = null;
	for (const target of world.targets ?? []) {
		const offset = sub(target, origin);
		const dist = length(offset);
		if (dist <= 1e-6) continue;
		const along = dot(offset, direction);
		if (along <= 0 || along > limit) continue;
		const cos = along / dist;
		if (cos <= bestCos) continue;
		if (!targetClear(world.occluders, world.windows, origin, target)) continue;
		bestCos = cos;
		bestAlong = along;
	}

	const range =
		bestAlong !== null
			? Math.min(limit, Math.max(FIGHTER_RETICLE.minRange, bestAlong))
			: wall !== null
				? Math.max(FIGHTER_RETICLE.minRange, wall)
				: Math.min(maxRange, FIGHTER_RETICLE.defaultRange);
	return add(origin, scale(direction, range));
}

/**
 * Where the Fighter's aim brackets project on screen and at what view depth,
 * given the interpolated craft `pose` and this frame's final rendered camera
 * `view` (#4581). Null when behind the camera.
 */
export function fighterReticle(
	pose: FlightState,
	view: Pick<ChaseView, 'eye' | 'target' | 'up'>,
	world: FighterReticleWorld
): FighterReticle | null {
	const point = fighterReticlePoint(pose, world);
	const projected = worldAim(view, point);
	return projected ? { point, ...projected } : null;
}

const lerpVec = (a: Vec3, b: Vec3, alpha: number): Vec3 => ({
	x: a.x + (b.x - a.x) * alpha,
	y: a.y + (b.y - a.y) * alpha,
	z: a.z + (b.z - a.z) * alpha
});

/**
 * Live enemy centres in the current run, interpolated to `alpha`, for ranging
 * the Fighter's aim brackets in space, City Section 2 and on Earth (#4581).
 */
export function fighterTargets(run: Run, alpha: number): Vec3[] {
	const targets: Vec3[] = [];
	const intruder = run.mission?.intruder;
	if (intruder?.visible && run.mission.phase !== 'ended') {
		const before = run.missionBefore?.intruder?.position ?? intruder.position;
		targets.push(lerpVec(before, intruder.position, alpha));
	}
	for (const foe of allFoes(run)) {
		if (foe && leadAlive(foe)) targets.push(lerpVec(foe.before, foe.position, alpha));
	}
	for (const scout of run.scouts ?? []) {
		if (!scoutOut(scout)) continue;
		const centre = scoutBody(scout).center;
		const base = lerpVec(scout.before.position, scout.position, alpha);
		targets.push({
			x: base.x + (centre.x - scout.position.x),
			y: base.y + (centre.y - scout.position.y),
			z: base.z + (centre.z - scout.position.z)
		});
	}
	return targets;
}
