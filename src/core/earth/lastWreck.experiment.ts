import { toggle } from '../experimentEntry';

// `?lastwreck=on` (./lastWreck pickLastWreck): `sim`. It puts scrap in the town, so a run with it is off the Fastest runs board.
export const order = 292;

export default toggle({
	param: 'lastwreck',
	on: 'on',
	label: 'Your last wreck',
	about:
		'Go down on Earth, and your next run there is in the same town: your burnt-out Cyclone lies where you fell, with half the scrap you had in it, up to 12. Reach it before you go down again. Single player',
	issue: 4018,
	tag: 'sim'
});
