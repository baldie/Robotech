import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 906;

export default {
	'pilot-lamp': {
		about: 'The pilot on foot under a street lamp (#3016): its warm light on the suit and helmet',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-711.5:0:67:90`,
		frame: 24,
		camera: 'pilot,3.5,-35,-8'
	}
} satisfies Record<string, Scenario>;
