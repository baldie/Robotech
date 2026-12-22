/**
 * Rough and smooth patches on the city's asphalt and concrete (#2444,
 * Options > Experimental). The cel shader has no roughness channel: a face is
 * one flat tone. This gives the big plain surfaces one, and a soft sheen from
 * the ceiling's light that reads it: a smoother patch catches the light, a
 * rougher one does not, and the patches shift as the eye moves.
 *
 * The noise is the road's own asphalt texture (asphalt.ts), read again at its
 * own scales from the world's metres: from above on a floor, side on on a wall
 * (picked by the face's normal; every face here is flat, so no blend is
 * needed). So: no new texture, no sampler, nothing made at load. Its mips
 * settle to its middle, so far off a surface goes back to one tone, no shimmer.
 *
 * It multiplies the lit colour, so a shadow stays as deep as it was, and is
 * drawn before the glints and the ink, which lie over it untouched. A
 * compile-time define: with Today the shader is what it was.
 *
 * Taste call (materials): every number is a guess, not yet seen by David
 * (Taste.md).
 */
export interface CityRough {
	/** How far the patches go either side of the surface's middle smoothness. */
	readonly noise: number;
	/** How strongly the sheen lights the surface. */
	readonly strength: number;
	/** 0: patches alone, a surface's average tone kept as today. 1: the whole sheen, laid over it. */
	readonly sheen: number;
	/** Low power: one read of the noise, not two. */
	readonly lite: boolean;
}

export const CITY_ROUGHS = {
	worn: { noise: 3.5, strength: 0.4, sheen: 0 },
	sheen: { noise: 4.5, strength: 0.5, sheen: 0.5 }
} as const satisfies Record<string, Omit<CityRough, 'lite'>>;

/** `?cityrough=worn|sheen`: `view`. Anything else is today's, null. */
export function pickCityRough(search: string, lowPower: boolean): CityRough | null {
	const raw = new URLSearchParams(search).get('cityrough')?.trim().toLowerCase();
	return raw === 'worn' || raw === 'sheen' ? { ...CITY_ROUGHS[raw], lite: lowPower } : null;
}

/** Metres a side the noise repeats over, at its two reads: no multiple of each other, nor of the road's own. */
export const ROUGH_SCALES = [97, 23.7] as const;

/** A surface's middle smoothness, 0-1. */
const GLOSS = 0.4;
/** The brightest a surface may come out: under bloom's threshold (0.92), as a kit's (propShader.ts PROP_LIT_CAP). */
export const ROUGH_CAP = 0.88;
/** A plain face counts as concrete from this many metres on its short side: not a pole, a rail or a kerb. */
export const ROUGH_FACE = [1.2, 2.4] as const;

const f = (v: number) => v.toFixed(3);

/** The defines a street material takes for it: none with Today. */
export function roughDefines(rough: CityRough | undefined): string[] {
	if (!rough) return [];
	return [
		'#define ROUGH',
		`#define ROUGH_NOISE ${f(rough.noise)}`,
		`#define ROUGH_STRENGTH ${f(rough.strength)}`,
		`#define ROUGH_SHEEN ${f(rough.sheen)}`,
		...(rough.lite ? ['#define ROUGH_LITE'] : [])
	];
}

/** The sheen at a smoothness: more at a graze, and where the eye meets the ceiling's light mirrored. */
export const ROUGH_DECL = /* glsl */ `
#ifdef ROUGH
float roughSheen(float gloss, float graze, float nh) {
	return gloss * (0.3 + 0.7 * graze + pow(nh, 6.0 + 18.0 * gloss));
}
#endif`;

/** Reads the noise. Outside any branch, for its derivatives. Needs `n`. */
export const ROUGH_READ = /* glsl */ `
#ifdef ROUGH
	vec3 facing = abs(n);
	vec2 flatAt = facing.y > 0.5 ? vPos.xz : facing.x > facing.z ? vPos.zy : vPos.xy;
	// Red is the mottle and chips, green the wear, blue the broad drift, each about 0.5 (asphalt.ts):
	// patches 10 to 50 m across that read from the air, then smaller ones for the street.
	vec3 worn = texture2D(asphalt, flatAt / ${f(ROUGH_SCALES[0])} + vec2(0.19, 0.43)).rgb - 0.5;
	float roughNoise = worn.r * 0.3 + worn.g + worn.b;
#ifndef ROUGH_LITE
	worn = texture2D(asphalt, flatAt.yx / ${f(ROUGH_SCALES[1])} + vec2(0.57, 0.08)).rgb - 0.5;
	roughNoise += worn.r * 0.2 + worn.g * 0.7;
#endif
#endif`;

/**
 * Lays the sheen on `color`, after the bands and the shadow, before the
 * glints and the ink. The road and what is painted across it, paving, roofs
 * and pads, and walls round their glass; never glass, metal plating, grass, a
 * lit part, the trams (flag 4: the noise would slide along them) or anything
 * under a roof (cover.ts), out of the ceiling's light.
 */
export const ROUGH_SHADE = /* glsl */ `
#ifdef ROUGH
	float stony = 0.0;
	if ((pattern > 8.5 && pattern < 10.5) || (pattern > 13.5 && pattern < 15.5)) stony = 1.0;
	else if ((pattern > 24.5 && pattern < 25.5) || (pattern > 27.5 && pattern < 30.5)) stony = 1.0;
	else if (wall && pattern > 0.5 && pattern < 6.5) stony = 1.0 - glass;
	else if (pattern < 0.5 && !noInk) stony = smoothstep(${f(ROUGH_FACE[0])}, ${f(ROUGH_FACE[1])}, min(vFace.x, vFace.y));
	if (stony > 0.0 && !emissive && cov < 0.5 && mod(floor(flags / 4.0 + 0.01), 2.0) < 0.5) {
		vec3 toEye = normalize(eye - vPos);
		float graze = 1.0 - clamp(dot(n, toEye), 0.0, 1.0);
		graze *= graze * graze;
		float nh = clamp(dot(n, normalize(toEye + key)), 0.0, 1.0);
		float gloss = clamp(${f(GLOSS)} + ROUGH_NOISE * roughNoise, 0.05, 1.0);
		float level = roughSheen(${f(GLOSS)}, graze, nh) * (1.0 - ROUGH_SHEEN);
		float shine = (roughSheen(gloss, graze, nh) - level) * ROUGH_STRENGTH * stony;
		color = min(color * (1.0 + shine), max(color, vec3(${f(ROUGH_CAP)})));
	}
#endif`;
