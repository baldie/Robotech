/**
 * The mouse's sight, held (#397, #983, #929, #1025): the cursor on the
 * screen as the run reads it each step. Clamped to the aim cone, then held
 * inside the play area (the screen between the HUD's top bar and its bottom
 * band), then inside the gun's arc, with how far that leaves the reticle able
 * to go each way. The edge turn and the look's tilt measure against that
 * reach, not the cone: the play area's bottom sits well above the cone's, and
 * measured against the cone the reticle at the bottom asked for almost no
 * tilt, so looking down barely moved the view (#1025).
 *
 * One place for main.ts and the tests. Engine-free.
 */
import {
	aimLimits,
	aimToScreen,
	clampAim,
	heldReach,
	screenToAim,
	type AimCone,
	type AimPoint,
	type Lens,
	type Sight
} from './aim';
import { inPlay, type PlayArea } from './reticleDepth';

/**
 * The sight for a cursor at `cursor` (-1..1 each way, y down) on `lens`,
 * held in `area` and then by `arc` (the gun's reach on its seat and tilt;
 * null for none).
 */
export function heldSight(
	cursor: { x: number; y: number },
	lens: Lens,
	area: PlayArea,
	arc: ((p: AimPoint) => AimPoint) | null,
	cone?: AimCone
): Sight {
	const limits = aimLimits(lens);
	const hold = (p: AimPoint): AimPoint => {
		const held = screenToAim(inPlay(aimToScreen(clampAim(p, limits), lens), area), lens);
		return arc ? arc(held) : held;
	};
	const point = hold(screenToAim(cursor, lens));
	return {
		point,
		limits,
		reach: heldReach(point, limits, hold),
		...(cone ? { cone } : {})
	};
}
