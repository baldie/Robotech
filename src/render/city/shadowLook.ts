// How the city's cast shadows look (#2247), on top of #334's rig: the cel
// blue shadow tint and the darker Cel shadows tone, both standard (Cel
// shadows kept by David on 2026-12-21, #2414). Pure: the rig (shadowRig.ts)
// turns this into the `shadowTone` uniform, so it costs no shader variant or pass.

/**
 * The shadow's colour: the 1980s cel's cool blue-purple (David's verdict on
 * #2247), a bluer version of the base colour. `keep` is the most light a
 * shadowed face keeps as a share of the darkest band, before `CEL_KEEP`.
 * Never black (#87): it still keeps about 0.7 of it.
 */
const SHADOW = { rgb: [0.78, 0.76, 1.16], keep: 0.86 } as const;

/** Cel shadows take this much more off a shadowed face's light: stronger, still a lit tone. */
const CEL_KEEP = 0.82;

/**
 * The `shadowTone` uniform: rgb tint, and a the most light a shadowed face
 * keeps. `share` takes it down further (#2442, citySun.ts); 1 is the kept look.
 */
export function shadowTone(darkestBand: number, share = 1): [number, number, number, number] {
	const { rgb, keep } = SHADOW;
	return [rgb[0], rgb[1], rgb[2], darkestBand * keep * CEL_KEEP * share];
}
