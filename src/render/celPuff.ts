// The one look for every explosion, fire and smoke in the game (#1303): the
// intruder's death explosion (render/boom, #797) in the wounded intruder's cel
// smoke (render/smoke, #390). A flat puff with a lumpy edge, a lit side and a
// shaded one in hard steps, an ink outline; hot, it takes the fire's colours
// with a white-hot centre that shrinks as it cools, and an ember-red outline.
//
// David, 2026-12-13: "basically all explosions and smoke should be of that
// shell shaded type". So this chunk is the only place a puff's fire colours,
// edge and outline live: render/boom, render/smoke and render/smokeView (every
// city smoke column, ruin, car fire, dust and flame) all paste it into their
// fragment shaders and call celEdge and celPuff.
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';

/** Taste call (colour-lighting): a guess, not yet seen by David. The boom's own, since #797. */
export const BOOM_LOOK = {
	/** The white-hot centre, the fire's lit side, its shaded side, its outline. */
	core: [1, 0.96, 0.72],
	fire: [1, 0.62, 0.18],
	fireShade: [0.9, 0.3, 0.1],
	fireInk: [0.42, 0.1, 0.08]
} as const;

/** Uniforms the chunk reads: set them with setCelFire. */
export const CEL_UNIFORMS = ['celCore', 'celFire', 'celFireShade', 'celFireInk'] as const;

/**
 * GLSL for a fragment shader, before main(). `celEdge(corner, seed)` is the
 * lumpy edge's radius at that corner (discard past it); `celPuff(...)` is the
 * colour inside it. `heat` runs 0 (smoke) to 1 (white-hot); `shaded` is the
 * puff's side away from the light; `body`, `shade` and `ink` are its smoke;
 * `inkWidth` is the outline's share of the radius (0.13 on a boom's puff).
 */
export const CEL_PUFF_GLSL = /* glsl */ `
uniform vec3 celCore;
uniform vec3 celFire;
uniform vec3 celFireShade;
uniform vec3 celFireInk;
float celEdge(vec2 corner, float seed) {
	float a = atan(corner.y, corner.x);
	return 0.82 + 0.1 * sin(a * 3.0 + seed) + 0.07 * sin(a * 5.0 + seed * 2.3);
}
vec3 celPuff(vec2 corner, float edge, float seed, float heat, bool shaded, vec3 body, vec3 shade, vec3 ink, float inkAmount, float inkWidth) {
	float r = length(corner);
	float a = atan(corner.y, corner.x);
	// Hot to cold in two flat steps, like the cels: fire, then smoke.
	float hot = smoothstep(0.18, 0.3, heat);
	vec3 c = mix(body, celFire, hot);
	vec3 s = mix(shade, celFireShade, hot);
	if (shaded) c = mix(c, s, 0.85);
	// The white-hot centre, shrinking as it cools.
	float coreR = edge * 0.75 * smoothstep(0.45, 1.0, heat);
	if (r < coreR * (0.9 + 0.1 * sin(a * 4.0 + seed * 1.7))) c = celCore;
	if (r > edge - inkWidth) c = mix(c, mix(ink, celFireInk, hot), max(inkAmount, hot));
	return c;
}`;

/** Gives `material` the fire colours CEL_PUFF_GLSL reads. */
export function setCelFire(material: ShaderMaterial): void {
	const c3 = (c: readonly number[]) => new Color3(c[0], c[1], c[2]);
	material.setColor3('celCore', c3(BOOM_LOOK.core));
	material.setColor3('celFire', c3(BOOM_LOOK.fire));
	material.setColor3('celFireShade', c3(BOOM_LOOK.fireShade));
	material.setColor3('celFireInk', c3(BOOM_LOOK.fireInk));
}
