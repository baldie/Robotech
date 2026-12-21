import { choice } from '../core/experimentEntry';

// `?metalsparks=scrapes|lights|both` (render/metalSparks pickMetalSparks): `view`.
// The Low Poly VFX Kit's metal sparks (#2175), ported: trailing a driven car
// scraping a wall, a parked car or the Veritech, and a burst from a ceiling
// panel as it goes dark in a hurt building.
export const order = 215;

export default choice({
	param: 'metalsparks',
	label: 'Metal sparks',
	about:
		'Sparks trail a car scraping along a wall or another car, and burst from a ceiling light as it dies',
	issue: 2175,
	options: [
		{ value: 'off', label: 'Off' },
		{ value: 'scrapes', label: 'Car scrapes' },
		{ value: 'lights', label: 'Dying lights' },
		{ value: 'both', label: 'Both' }
	]
});
