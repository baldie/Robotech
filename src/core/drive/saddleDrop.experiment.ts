import { toggle } from '../experimentEntry';

// `?saddlejump=on` (./saddleDrop pickSaddleDrop): `sim`.
export const order = 281;

export default toggle({
	param: 'saddlejump',
	on: 'on',
	label: 'Jump into the saddle',
	about:
		'On Earth, jump from a storey up or more and come down on your parked Cyclone: you land in the saddle, already riding, with nothing to press',
	issue: 4263,
	tag: 'sim'
});
