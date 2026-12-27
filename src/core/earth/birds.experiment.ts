import { toggle } from '../experimentEntry';

// `?birds=on` (core/earth/birds pickBirds; net/cityRules, render/city/birdView): `sim`.
// Rooftop birds (#3239): flocks in the Earth town that go up when something loud
// comes through. The Invid take no notice of them.
export const order = 248;

export default toggle({
	param: 'birds',
	on: 'on',
	label: 'Rooftop birds',
	about:
		'Birds in the Earth town burst off a roof when an engine, a shot, a blast or an Invid comes near',
	issue: 3239
});
