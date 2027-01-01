import { toggle } from '../experimentEntry';

// `?ridemine=on` (./mineSaddle pickMineRide; net/cityRules): `sim`. A hold of Get off drops the mine in hand behind the Cyclone (#4017).
export const order = 286;

export default toggle({
	param: 'ridemine',
	on: 'on',
	label: 'Drop mines while riding',
	about:
		'On Earth, get on the Cyclone with a mine in your hand and hold Get off for a moment: it drops behind you and arms a second later. A quick press still gets you off',
	issue: 4017,
	tag: 'sim'
});
