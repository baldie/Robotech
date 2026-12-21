import { toggle } from '../../core/experimentEntry';

// `?glints=on` (render/city/sheen pickGlints; render/city/index, kitView): `view`.
// Glass and metal glints (#2249): windows and cars catch the ceiling's lights
// in hard-edged anime steps as the eye moves past.
export const order = 231;

export default toggle({
	param: 'glints',
	on: 'on',
	label: 'Glass and metal glints',
	about: "Hard anime glints of the ceiling's lights on windows and cars as you fly past",
	issue: 2249
});
