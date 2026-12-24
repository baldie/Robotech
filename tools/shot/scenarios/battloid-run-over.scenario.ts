import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 447;

/**
 * Battloid walks over a car the player left (#2879): lifted and set down again
 * (Use twice, `?shotcarside=9`), it is the run's own car from then on, not the
 * city's; then the Battloid walks on (W) over it. It is wrecked underfoot, as
 * a parked one is (#413).
 */
export default {
	'battloid-run-over': {
		about:
			'Battloid walks over a car the player left (#2879): wrecked underfoot, as one the city parked',
		query: `${SHOT_CITY}&at=backtohull&death=off&shotcarside=9`,
		steps: [
			{ frame: 10, press: ['KeyF'] },
			{ frame: 60, press: ['KeyF'] },
			{ frame: 80, down: ['KeyW'] }
		],
		frame: 126,
		camera: 'craft,22,~150,-22'
	}
} satisfies Record<string, Scenario>;
