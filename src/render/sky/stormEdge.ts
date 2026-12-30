/**
 * The storm's edge as it is seen from outside it (#3445): from town, nothing.
 * The sand, and whatever stands or walks out there, runs into the horizon with
 * no line, so the desert goes on for ever and whoever comes out of it does so a bit
 * at a time. Ride out, and dust climbs the sky ahead, only ahead, before the
 * air itself closes in (./stormAir).
 *
 * One uniform, `stormRise`: xy the way out from town past the eye (plan), z how
 * far the dust has risen there (0-1), w 1 where none of this is (the yard
 * beyond the mesa, which has a storm of its own). Unset, it reads as from town.
 *
 * Engine-free. Taste call (colour-lighting): every number and colour a guess,
 * not yet seen by David (Taste.md).
 */
import { STORM, stormOut } from '../../core/earth/stormRing';

export type V3 = readonly [number, number, number];
export type V4 = readonly [number, number, number, number];

export const DUST = {
	/** What everything fades to in the thick of it, and what rises ahead. */
	thick: [0.79, 0.63, 0.44],
	/** Its billows where the low sun lands on them, and where it does not. */
	lit: [0.94, 0.79, 0.58],
	shade: [0.64, 0.5, 0.38]
} as const satisfies Record<string, V3>;

export const EDGE = {
	/** What stands this far out (m, `stormOut`) begins to be lost from outside, and at the other is gone. */
	melts: [STORM.from + 10, STORM.blind - 6],
	/** ...but never this near the eye (m): from the other on, wholly. */
	near: [25, 140],
	/** The dust begins to climb the sky for an eye this far out, and has climbed all it does at the other (#3815). */
	rises: [670, 890]
} as const;

const ease = (v: number, [a, b]: readonly [number, number]) => {
	const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
	return t * t * (3 - 2 * t);
};

/** How far the dust has risen ahead of an eye `out` m out, 0-1. */
export const risen = (out: number): number => ease(out, EDGE.rises);

/** The share of a thing at `at` still seen from `eye`, outside: the shaders' own sum, for what is drawn without them. */
export function stormShows(
	at: { readonly x: number; readonly z: number },
	eye: { readonly x: number; readonly z: number }
): number {
	const far = Math.hypot(at.x - eye.x, at.z - eye.z);
	return 1 - ease(stormOut(at.x, at.z), EDGE.melts) * ease(far, EDGE.near);
}

const f = (n: number) => n.toFixed(3);
const range = ([a, b]: readonly [number, number]) => `${f(a)}, ${f(b)}`;

/** `stormRisen(way, rise)`: how far the dust has risen toward `way`, a unit vector on plan. */
export const STORM_RISEN = /* glsl */ `
float stormRisen(vec2 way, vec4 rise) {
	return rise.z * smoothstep(-0.3, 0.9, dot(way, rise.xy));
}`;

/** `stormMelt(c, air, at, eye, rise)`: the colour `c` of a thing at `at`, run into the horizon behind it, whose haze is `air`. */
export const STORM_MELT = /* glsl */ `${STORM_RISEN}
vec3 stormMelt(vec3 c, vec3 air, vec3 at, vec3 eye, vec4 rise) {
	vec2 way = at.xz - eye.xz;
	float far = length(way);
	float lost = (1.0 - rise.w) * smoothstep(${range(EDGE.near)}, far)
		* smoothstep(${range(EDGE.melts)}, length(vec2(at.x * ${f(STORM.squash)}, at.z)));
	vec3 behind = mix(air, vec3(${DUST.thick.map(f).join(', ')}), stormRisen(way / max(far, 0.01), rise));
	return mix(c, behind, lost);
}`;
