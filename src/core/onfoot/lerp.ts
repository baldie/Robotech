import type { Pilot } from './pilot';
import { turnBetween } from './pilot';

/**
 * The pilot drawn between two steps (#222): where they are and which way
 * the body faces, eased by `alpha`. The look is the newer step's: the mouse is
 * the camera, and a look held back by a frame would feel slow.
 */
export function lerpPilot(before: Pilot, after: Pilot, alpha: number): Pilot {
	const a = Math.min(1, Math.max(0, alpha));
	const mix = (p: number, q: number) => p + (q - p) * a;
	return {
		...after,
		position: {
			x: mix(before.position.x, after.position.x),
			y: mix(before.position.y, after.position.y),
			z: mix(before.position.z, after.position.z)
		},
		facing: before.facing + turnBetween(before.facing, after.facing) * a,
		stride: mix(before.stride, after.stride),
		gait: mix(before.gait, after.gait),
		crouch: mix(before.crouch ?? 0, after.crouch ?? 0)
	};
}
