/**
 * The pilot's helmet stripe in the player's colour (#1578, #1550 A): the
 * shader side of core/multiplayer/livery (`onStripe`, `recolour`), which it
 * mirrors. Red, today's colour, adds nothing, so the pilot's shader and every
 * single-player shot stay exactly as they were.
 */
import {
	HELMET_STRIPE,
	liveryShift,
	STRIPE_CHROMA,
	STRIPE_HUE,
	type Livery
} from '../../core/multiplayer/livery';

const f = (v: number) => v.toFixed(4);

/** Declarations and the `livery()` function the prop fragment calls under `LIVERY`. */
export const LIVERY_GLSL = /* glsl */ `
#ifdef LIVERY
// How far red's hue turns, a fraction of a turn (core/multiplayer/livery liveryShift / 360).
uniform float liveryShift;
float liveryChannel(float p, float q, float t) {
	float k = fract(t);
	if (k < 1.0 / 6.0) return p + (q - p) * 6.0 * k;
	if (k < 0.5) return q;
	if (k < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - k) * 6.0;
	return p;
}
// The helmet stripe (core HELMET_STRIPE, onStripe) turned to the player's hue,
// lightness and saturation kept (core recolour). Anything else as it was.
vec3 livery(vec3 c, vec2 uv) {
	if (uv.x < ${f(HELMET_STRIPE.u0)} || uv.x > ${f(HELMET_STRIPE.u1)} || uv.y < ${f(HELMET_STRIPE.v0)} || uv.y > ${f(HELMET_STRIPE.v1)}) return c;
	float mx = max(c.r, max(c.g, c.b));
	float mn = min(c.r, min(c.g, c.b));
	float d = mx - mn;
	if (d < ${f(STRIPE_CHROMA)}) return c;
	float h = mx == c.r ? mod((c.g - c.b) / d + 6.0, 6.0) : mx == c.g ? (c.b - c.r) / d + 2.0 : (c.r - c.g) / d + 4.0;
	h /= 6.0;
	if (min(h, 1.0 - h) > ${f(STRIPE_HUE / 360)}) return c;
	float l = (mx + mn) * 0.5;
	float s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
	float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
	float p = 2.0 * l - q;
	h += liveryShift;
	return vec3(liveryChannel(p, q, h + 1.0 / 3.0), liveryChannel(p, q, h), liveryChannel(p, q, h - 1.0 / 3.0));
}
#endif
`;

/** What a pilot material adds for a livery: nothing for red, so today's shader is unchanged. */
export function pilotLivery(livery: Livery): {
	defines: string[];
	uniforms: string[];
	shift: number;
} {
	const shift = liveryShift(livery);
	return shift === 0
		? { defines: [], uniforms: [], shift: 0 }
		: { defines: ['#define LIVERY'], uniforms: ['liveryShift'], shift: shift / 360 };
}
