import { choice } from '../../core/experimentEntry';

// `?shadowmood=blue|wartime` (render/city/shadowLook pickShadowMood; render/city/shadowRig): `view`.
// The city's shadow tint (#2247): today's pale cool tone, a saturated 80s cel
// blue-purple, or darker shadows with a warm amber bounce.
export const order = 221;

export default choice({
	param: 'shadowmood',
	label: 'Shadow mood',
	about: "The city shadows' tint: today's, a cool cel blue-purple, or a darker wartime amber",
	issue: 2247,
	options: [
		{ value: 'today', label: 'Today' },
		{ value: 'blue', label: 'Cel blue' },
		{ value: 'wartime', label: 'Wartime' }
	]
});
