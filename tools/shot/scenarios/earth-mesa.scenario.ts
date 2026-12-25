import { EARTH, type Scenario } from './common.ts';

export const order = 1620;

export default {
	'earth-mesa-yard': {
		about: 'The yard beyond the mesa (#2905), as a run that starts there finds it',
		query: `${EARTH}&at=yard`,
		frame: 30
	},
	'earth-mesa-fence': {
		about: 'The yard (#2905) from its middle, looking out through the fence at the storm',
		query: `${EARTH}&at=yard&shotpilot=-722:0:-664:215`,
		frame: 30
	},
	'earth-tunnel-in': {
		about: "The mesa's tunnel (#2905) from before the yard's mouth",
		query: `${EARTH}&at=yard&shotpilot=-716:0:-658:95`,
		frame: 30
	},
	'earth-tunnel-bend': {
		about: "The dark of the tunnel's bend (#2905), where the yard gives way to the town",
		query: `${EARTH}&at=yard&shotpilot=-664:0:-655:31`,
		frame: 30
	},
	'earth-mesa': {
		about: 'The mesa from the town side, shut, with the storm behind it (#2905)',
		query: `${EARTH}&shotpilot=-560:0:-70:290`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
