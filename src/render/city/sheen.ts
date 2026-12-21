// Macross City's outlines by distance and its glass-and-metal glints (#2249),
// two Options > Experimental toggles, both off by default (taste:materials).
//
// City outlines (`?inkdepth=on`): today's per-geometry ink (shader.ts,
// propShader.ts) keeps its bold black near the eye; farther out its line thins
// and its colour leaves the near ink's black for a soft blue-grey in the haze's
// family, so the midground stops reading as wireframe. It is the ink each
// shader already draws, re-weighted by the distance it already measures: no
// pass, no draw, a few instructions. Off, the GLSL below is today's math.
//
// Glass and metal glints (`?glints=on`): the eye's ray mirrored off a pane or a
// car's paint up to the hold's ceiling, lit where it meets a row of the
// ceiling's strip lights, in two hard steps (a pale sheen, a white core). The
// reflected rows slide over a facade as the eye moves, so the windows catch the
// lights flying past. It fades out once a row is smaller than a pixel or two in
// the reflection, so far towers never sparkle. In the existing shaders: no draw.
//
// Both are compile-time defines (`INK_DEPTH`, `GLINTS`), so a phone with them
// off pays nothing, and with them on pays the few instructions above.
const f = (v: number) => v.toFixed(3);

// `?inkdepth=on` (render/city/index cityMaterial, kitView propMaterial): `view`.
export function pickInkDepth(search: string): boolean {
	const raw = new URLSearchParams(search).get('inkdepth')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

// `?glints=on` (render/city/index cityMaterial, kitView propMaterial): `view`.
export function pickGlints(search: string): boolean {
	const raw = new URLSearchParams(search).get('glints')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * How the ink changes with distance (metres). Inside `near` it is today's ink;
 * by `far` it is `thin` of its width and fully the far tint. Taste guess.
 */
export const INK_DEPTH = {
	near: 60,
	far: 520,
	/** Share of the near width the far line keeps (today's is 1.6 px). */
	thin: 0.55,
	/** The far line: a soft blue-grey, the haze's family a step darker. */
	tint: [0.42, 0.5, 0.62] as const,
	/** How much of the far line is that tint, the rest a lighter shade of the face. */
	tintShare: 0.6
} as const;

/**
 * The strip lights a glint mirrors (metres, on the ceiling's plan): one strip
 * `strip` long and `width` wide in every `cell`, the core step `core` of that.
 * A stylised stand-in for the ceiling's own lights (shader.ts HOLD_CEILING,
 * which vary face by face), regular so the reflection stays cheap.
 */
export const GLINT = {
	/** How far up the mirrored rows hang: nearer than the real ceiling (440 m), so each glint is a bold shape, not a dash. */
	reach: 140,
	cell: [60, 36] as const,
	strip: 36,
	width: 10,
	/** The least rise the mirrored ray is taken to have, so a skimming one stays sharp enough to read. */
	minRise: 0.3,
	core: 0.4,
	/** The sheen step's share of the glint colour, and the core's. */
	steps: [0.55, 1] as const,
	/** Near white, a touch of blue: the core alone reaches bloom (#1248), as a highlight should. */
	rgb: [0.93, 0.97, 1.0] as const
} as const;

/**
 * Both shaders' ink helpers: the line's width in pixels and its colour at a
 * distance. Needs the `ink` uniform. Without INK_DEPTH they are today's.
 */
export const INK_GLSL = /* glsl */ `
#ifdef INK_DEPTH
float inkFar(float dist) { return smoothstep(${f(INK_DEPTH.near)}, ${f(INK_DEPTH.far)}, dist); }
float inkPx(float dist) { return ink.y * mix(1.0, ${f(INK_DEPTH.thin)}, inkFar(dist)); }
vec3 inked(vec3 color, float dist) {
	vec3 far = mix(color * 0.6, vec3(${INK_DEPTH.tint.map(f).join(', ')}), ${f(INK_DEPTH.tintShare)});
	return mix(color * 0.32, far, inkFar(dist));
}
#else
float inkPx(float dist) { return ink.y; }
vec3 inked(vec3 color, float dist) { return color * 0.32; }
#endif
`;

/**
 * Both shaders' glint: 0, the sheen step or the core step at p, normal n,
 * seen from `eye`. Call it outside any branch: it takes derivatives.
 */
export const GLINT_GLSL = /* glsl */ `
#ifdef GLINTS
float ceilingGlint(vec3 p, vec3 n) {
	vec3 r = reflect(normalize(p - eye), n);
	// Stylised: a mirror looking down sees the ceiling's rows too, as if mirrored in the street,
	// so the glints play from a flying eye above the panes as well as from the street.
	float up = max(abs(r.y), ${f(GLINT.minRise)});
	vec2 c = p.xz + r.xz * (${f(GLINT.reach)} / up);
	vec2 q = abs(mod(c, vec2(${f(GLINT.cell[0])}, ${f(GLINT.cell[1])})) - vec2(${f(GLINT.cell[0] / 2)}, ${f(GLINT.cell[1] / 2)}));
	vec2 hf = vec2(${f(GLINT.strip / 2)}, ${f(GLINT.width / 2)});
	float blur = max(max(fwidth(c.x), fwidth(c.y)), 1e-3);
	// Hard edges, antialiased over the pixel's footprint in the reflection.
	vec2 o = clamp((hf - q) / blur + 0.5, 0.0, 1.0);
	vec2 k = clamp((hf * ${f(GLINT.core)} - q) / blur + 0.5, 0.0, 1.0);
	float g = mix(0.0, ${f(GLINT.steps[0])}, o.x * o.y);
	g = mix(g, ${f(GLINT.steps[1])}, k.x * k.y);
	// Gone where the strip shrinks under a pixel or two, and where the mirror skims the horizon.
	return g * (1.0 - smoothstep(${f(GLINT.width * 0.5)}, ${f(GLINT.width * 1.5)}, blur)) * smoothstep(0.02, 0.12, abs(r.y));
}
#endif
`;

/** The glint's colour as a GLSL vec3. */
export const GLINT_RGB = `vec3(${GLINT.rgb.map(f).join(', ')})`;

/** The defines a city or prop material takes for its look's switches. */
export function sheenDefines(look: { readonly inkDepth?: true; readonly glints?: true }): string[] {
	return [
		...(look.inkDepth ? ['#define INK_DEPTH'] : []),
		...(look.glints ? ['#define GLINTS'] : [])
	];
}
