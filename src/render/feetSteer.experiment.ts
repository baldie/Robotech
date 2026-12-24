import { toggle } from '../core/experimentEntry';

// `?feetsteer=on` (render/feetSteer pickFeetSteer): `view`.
// Feet steer (#2979): in Fighter, in space and in the city, the four tail
// nozzles tilt up and down with the stick, never sideways (#3002), and the
// main flames lean with them.
export const order = 241;

export default toggle({
	param: 'feetsteer',
	on: 'on',
	label: 'Feet steer',
	about:
		"Your fighter's engine nozzles and their flames tilt up and down as you climb, dive and bank, and level when you let go",
	issue: 2979
});
