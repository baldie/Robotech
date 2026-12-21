// How the city's cast shadows look (#2247), on top of #334's rig: the Cel
// shadows toggle and the Shadow mood choice, both Options > Experimental.
// Pure: the rig (shadowRig.ts) turns these into the `shadowTone` and
// `shadowCel` uniforms, so neither costs a shader variant or a pass.

/** The shadow's tint: today's (#334), a cel blue-purple, or a darker wartime amber. */
export type ShadowMood = 'today' | 'blue' | 'wartime';

// `?shadowmood=blue|wartime` (render/city/shadowRig): `view`.
export function pickShadowMood(search: string): ShadowMood {
	const raw = new URLSearchParams(search).get('shadowmood')?.trim().toLowerCase();
	return raw === 'blue' || raw === 'wartime' ? raw : 'today';
}

// `?celshadows=on` (render/city/shadowRig): `view`.
export function pickCelShadows(search: string): boolean {
	const raw = new URLSearchParams(search).get('celshadows')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * Per mood: the colour a shadow multiplies in, and the most light a shadowed
 * face keeps as a share of the darkest band. Never black (#87): the darkest,
 * wartime with Cel shadows on, still keeps 0.64 of it.
 * - today: #334's pale cool tint, as shipped.
 * - blue: the 1980s cel's shadow, a cooler, bluer version of the base colour.
 * - wartime: darker, and warm, as if amber light bounced into it.
 */
const MOODS: Readonly<
	Record<ShadowMood, { rgb: readonly [number, number, number]; keep: number }>
> = {
	today: { rgb: [0.88, 0.91, 1.06], keep: 0.9 },
	blue: { rgb: [0.78, 0.76, 1.16], keep: 0.86 },
	wartime: { rgb: [1.04, 0.86, 0.66], keep: 0.78 }
};

/** Cel shadows take this much more off a shadowed face's light: stronger, still a lit tone. */
const CEL_KEEP = 0.82;

/** The `shadowTone` uniform: rgb tint, and a the most light a shadowed face keeps. */
export function shadowTone(
	mood: ShadowMood,
	cel: boolean,
	darkestBand: number
): [number, number, number, number] {
	const { rgb, keep } = MOODS[mood];
	return [rgb[0], rgb[1], rgb[2], darkestBand * keep * (cel ? CEL_KEEP : 1)];
}
