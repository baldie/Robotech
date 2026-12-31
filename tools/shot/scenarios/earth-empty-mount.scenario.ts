import { openingBike } from '../../../src/core/earth/opening.ts';
import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';

export const order = 1592.5;

const bike = openingBike();
/** In the yard beside the dry Cyclone: a press skips the landing, the next gets on. */
const query = `${EARTH}&at=opening&shotpilot=${bike.x.toFixed(2)}:0:${(bike.z - 1.1).toFixed(2)}:0`;
const steps: Step[] = [
	{ frame: 9, down: ['KeyF'] },
	{ frame: 10, up: ['KeyF'] },
	{ frame: 20, down: ['KeyF'] },
	{ frame: 21, up: ['KeyF'] }
];

export default {
	'earth-empty-mount': {
		about: 'On the Cyclone with nothing in its tank (#4095): the words, and the empty bar',
		query,
		frameMs: 100,
		steps,
		frame: 40,
		hud: true
	},
	'earth-empty-mount-phone': {
		about: 'The same on a phone held upright, with Accelerate there to try',
		query,
		frameMs: 100,
		steps,
		frame: 40,
		hud: true,
		device: 'phone'
	},
	'earth-empty-mount-landscape': {
		about: 'The same on a phone on its side',
		query,
		frameMs: 100,
		steps,
		frame: 40,
		hud: true,
		device: 'phone-landscape'
	}
} satisfies Record<string, Scenario>;
