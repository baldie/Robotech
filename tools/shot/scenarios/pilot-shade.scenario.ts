import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 907;

export default {
	'pilot-shade': {
		about:
			"The pilot on foot in a building's shadow (#3016): the suit as dark as the shade it stands in",
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-697:0.25:90:270`,
		frame: 24,
		camera: 'pilot,4,150,-10'
	}
} satisfies Record<string, Scenario>;
