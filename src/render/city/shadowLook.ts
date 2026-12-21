// How the city's cast shadows look (#2247), on top of #334's rig: the cel
// blue shadow tint (standard) and the Cel shadows toggle (Options > Experimental).
// Pure: the rig (shadowRig.ts) turns these into the `shadowTone` and
// `shadowCel` uniforms, so neither costs a shader variant or a pass.

// `?celshadows=on` (render/city/shadowRig): `view`.
export function pickCelShadows(search: string): boolean {
	const raw = new URLSearchParams(search).get('celshadows')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * The shadow's colour: the 1980s cel's cool blue-purple (David's verdict on
 * #2247), a bluer version of the base colour. `keep` is the most light a
 * shadowed face keeps as a share of the darkest band. Never black (#87): with
 * Cel shadows on it still keeps about 0.7 of it.
 */
const SHADOW = { rgb: [0.78, 0.76, 1.16], keep: 0.86 } as const;

/** Cel shadows take this much more off a shadowed face's light: stronger, still a lit tone. */
const CEL_KEEP = 0.82;

/** The `shadowTone` uniform: rgb tint, and a the most light a shadowed face keeps. */
export function shadowTone(cel: boolean, darkestBand: number): [number, number, number, number] {
	const { rgb, keep } = SHADOW;
	return [rgb[0], rgb[1], rgb[2], darkestBand * keep * (cel ? CEL_KEEP : 1)];
}
