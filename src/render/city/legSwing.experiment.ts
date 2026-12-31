import { toggle } from '../../core/experimentEntry';

// `?legswing=on` (./legSwing pickLegSwing): `view`.
export const order = 283;

export default toggle({
	param: 'legswing',
	on: 'on',
	label: 'Swing onto the Cyclone',
	about:
		'On Earth, you are seen swinging a leg over the Cyclone as you get on and off it. You can ride or walk off at once, as before',
	issue: 4086,
	tag: 'view'
});
