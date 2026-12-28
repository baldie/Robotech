import { EARTH, type Scenario } from './common.ts';

export const order = 1548;

/** The edge of the desert (#3445), on foot: as far out along each of three ways, then in the soft sand. */
export default {
	'earth-desert-north': {
		about: 'Nearly at the storm, straight out across the main street: dust rising ahead (#3445)',
		query: `${EARTH}&scout=off&shotpilot=20:0:600:0`,
		frame: 30
	},
	'earth-desert-east': {
		about: 'The same along the main street, as far out as the storm has it (#3445)',
		query: `${EARTH}&scout=off&shotpilot=666:0:20:90`,
		frame: 30
	},
	'earth-desert-diagonal': {
		about: 'The same out between the two, where a square would have its corner (#3445)',
		query: `${EARTH}&scout=off&shotpilot=446:0:446:45`,
		frame: 30
	},
	'earth-desert-phone': {
		about: 'The desert from the edge of town on a phone held sideways, to its horizon (#3445)',
		query: `${EARTH}&scout=off&shotpilot=300:0:60:60`,
		frame: 30,
		device: 'phone-landscape'
	},
	'earth-desert-wave': {
		about: 'A wave coming in off the sand, out of the horizon a little at a time (#3445)',
		query: `${EARTH}&at=chase&wave=4&death=off`,
		frame: 40,
		frameMs: 100,
		camera: '-600:3:-132,0,258,0'
	},
	'earth-desert-sunk': {
		about: "In the storm's soft sand, a little way down in it (#3445)",
		query: `${EARTH}&scout=off&shotpilot=497:0:549:37`,
		frame: 30,
		camera: 'pilot,5,60,6'
	}
} satisfies Record<string, Scenario>;
