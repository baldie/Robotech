import { toggle } from '../core/experimentEntry';

// `?feetsteer=on` (render/feetSteer pickFeetSteer): `view`.
// Feet steer (#2979): in Fighter, in space and in the city, the four tail
// nozzles tilt with the stick and the main flames lean with them.
export const order = 241;

export default toggle({
	param: 'feetsteer',
	on: 'on',
	label: 'Feet steer',
	about:
		"Your fighter's engine nozzles and their flames tilt as you steer, and level when you let go",
	issue: 2979
});
