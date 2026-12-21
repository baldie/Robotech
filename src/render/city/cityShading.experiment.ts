import { choice } from '../../core/experimentEntry';

// `?cityao=baked|ssao` (render/city/ambient pickCityAo; render/city/shadowRig, render/city/ssaoView): `view`.
// City shading (#2303) for card #2298: darkening in the creases where streets
// meet walls. Today's (none beyond the contact bands), A baked at load, or B
// half-resolution SSAO on a PC (off on touch devices).
export const order = 222;

export default choice({
	param: 'cityao',
	label: 'City shading',
	about:
		'Ambient occlusion in the city streets: today, baked into the city, or live SSAO (PC only; off on phones)',
	issue: 2298,
	options: [
		{ value: 'off', label: 'Today' },
		{ value: 'baked', label: 'Baked (A)' },
		{ value: 'ssao', label: 'SSAO (B)' }
	]
});
