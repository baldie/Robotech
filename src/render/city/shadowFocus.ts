// What the city's shadow maps centre on (#1244, #1512): kept apart from
// shadowRig.ts so a test can run it on a plain scene.
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { playerFocus, shadowFocus } from '../casters';

/**
 * Into `out`: what a cutscene frames (#1244: a raid's wave lands far from the
 * player), else the pilot while out of the machine (#1512: on foot, the
 * machine stays parked where it was left), else the machine itself, else
 * the eye. Every caster near the player, of whatever kind, is in the squares.
 */
export function castFocus(scene: Scene, eye: Vector3, out: Vector3): Vector3 {
	const at = shadowFocus(scene) ?? playerFocus(scene);
	if (at) return out.set(at.x, at.y, at.z);
	const pivot = scene.getTransformNodeByName('Flight pivot');
	return pivot ? out.copyFrom(pivot.getAbsolutePosition()) : out.copyFrom(eye);
}
