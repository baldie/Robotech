// Steady seeds (#486, #1107): the one rule for a per-face or per-mark seed
// that a fragment shader hashes.
//
// A seed reaches the fragment shader as a varying: interpolated, so never
// quite the value every corner carries, and off by a different hair at every
// pixel as the camera moves. A sine hash (fract(sin(x * big) * bigger)) turns
// that hair into a different panel, tint, glint or crack at every pixel: the
// hold's plated walls and the windows flashed as the camera moved (#486), and
// the hop cracks' ink broke into torn, crawling dashes (#1107), whatever the
// depth rule did. So a seed is stored on a whole step of 1/SEED_STEPS, exact
// in a float (`steadySeed`), and the shader rounds the varying back to that
// step before it hashes (`glslSteadySeed`).
//
// Engine-free, so core-adjacent code and tests can use it.

export const SEED_STEPS = 65536;

/** `seed` as the shader will read it: on a whole step, in [0, 1). */
export function steadySeed(seed: number): number {
	const k = Math.round((seed - Math.floor(seed)) * SEED_STEPS) % SEED_STEPS;
	return k / SEED_STEPS;
}

/** GLSL for `varying` (an expression holding a steadySeed) back on its whole step: the same at every pixel. */
export function glslSteadySeed(varying: string): string {
	const steps = SEED_STEPS.toFixed(1);
	return `(floor(${varying} * ${steps} + 0.5) / ${steps})`;
}
