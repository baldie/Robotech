/**
 * Pure visual parameters for the Flowers of Life pink hallucination post-process
 * (#3713). Engine-free so tests can verify the progressive layering (pink edge
 * ripples -> magenta afterimages -> drifting petal patterns -> breathing
 * landscape distortion), center readability, reduced-motion damping, and
 * absence of rapid flashes without a WebGL context.
 *
 * Taste call (taste:colour-lighting): exact pink/magenta palette and layer ramp
 * curves are guesses, not yet seen by David.
 */
import { clamp } from '../math';

export interface HallucinationUniforms {
	/** Whether the post-process pass should be attached to the camera. */
	readonly active: boolean;
	/** Overall hallucination intensity (0..1). */
	readonly intensity: number;
	/** Layer 1 (0..1): pink ripples at the edges of the screen. */
	readonly ripples: number;
	/** Layer 2 (0..1): magenta afterimages / ghost trails. */
	readonly afterimage: number;
	/** Layer 3 (0..1): drifting petal patterns around the periphery. */
	readonly petals: number;
	/** Layer 4 (0..1): slow breathing landscape distortion (0 under reduced motion). */
	readonly breathe: number;
	/**
	 * Phase clock in seconds for slow organic waves (held constant at 0 under
	 * reduced motion so ripples and petals never swim or strobe).
	 */
	readonly timeSec: number;
	/** 1 for normal motion, 0 for reduced motion. */
	readonly motion: number;
}

const smoothstep = (edge0: number, edge1: number, x: number): number => {
	const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
	return t * t * (3 - 2 * t);
};

/**
 * Computes shader uniforms from core hallucination visual intensity (`0..1`),
 * the sim clock (`clockMs`), and the user's `prefers-reduced-motion` flag.
 */
export function hallucinationUniforms(
	rawIntensity: number,
	clockMs: number,
	reducedMotion: boolean
): HallucinationUniforms {
	const intensity = clamp(rawIntensity, 0, 1);
	if (intensity <= 0.001) {
		return {
			active: false,
			intensity: 0,
			ripples: 0,
			afterimage: 0,
			petals: 0,
			breathe: 0,
			timeSec: 0,
			motion: reducedMotion ? 0 : 1
		};
	}

	// Gradual layering as playback/sim progress advances from 0 to 1:
	// 1) Pink edge ripples appear right away.
	// 2) Magenta afterimages fade in from ~15% to 65%.
	// 3) Drifting petal patterns layer in from ~30% to 80%.
	// 4) Breathing landscape warp layers in from ~45% to 95% (disabled under reduced motion).
	const ripples = Math.max(intensity * 0.45, smoothstep(0.0, 0.28, intensity));
	const afterimage = smoothstep(0.15, 0.65, intensity) * (reducedMotion ? 0.35 : 1);
	const petals = smoothstep(0.3, 0.8, intensity);
	const breathe = reducedMotion ? 0 : smoothstep(0.45, 0.95, intensity);

	return {
		active: true,
		intensity,
		ripples,
		afterimage,
		petals,
		breathe,
		timeSec: reducedMotion ? 0 : (clockMs / 1000) % 10_000,
		motion: reducedMotion ? 0 : 1
	};
}
