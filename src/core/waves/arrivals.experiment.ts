import { choice } from '../experimentEntry';

// `?arrivals=gradual` (#2200, core/waves gradualArrivals, guide/skill): `sim`.
// Gradual enemy arrivals: one new enemy type every three waves from wave 3,
// red Miriya at wave 15, and fixed aim per type (red Miriya runs SHARPEST).
export const order = 135;

export default choice({
	param: 'arrivals',
	label: 'Enemy arrivals',
	about:
		'Bring in one new enemy type every three waves through wave 15 (red Miriya last) and keep aim fixed per type',
	issue: 2200,
	options: [
		{ value: 'today', label: 'Today' },
		{ value: 'gradual', label: 'Gradual' }
	]
});
