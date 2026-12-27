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
	'earth-mouth': {
		about: "Out of the dark (#2905): the town's mouth from inside the tunnel",
		query: `${EARTH}&at=mouth&scout=off`,
		frame: 30
	},
	'earth-mouth-ride': {
		about: 'The first view of the town (#2905), riding out of the tunnel',
		query: `${EARTH}&at=mouth&scout=off&shotdrive=whole`,
		steps: [{ frame: 5, down: ['ShiftLeft'] }],
		frame: 119
	},
	'earth-mouth-phone': {
		about: 'The first view of the town (#2905) on a phone held sideways',
		query: `${EARTH}&at=mouth&scout=off&shotdrive=whole`,
		steps: [{ frame: 5, down: ['ShiftLeft'] }],
		frame: 119,
		device: 'phone-landscape'
	},
	'earth-rocks': {
		about: 'The rocks shutting the way in behind the player (#2905)',
		query: `${EARTH}&at=mouth&scout=off&shotdrive=whole`,
		steps: [{ frame: 5, down: ['ShiftLeft'] }],
		frame: 112,
		frameMs: 48,
		camera: '-699:3:0,30,250,-8'
	},
	'earth-mesa': {
		about: 'The mesa from the town side, shut, with the storm behind it (#2905)',
		query: `${EARTH}&shotpilot=-560:0:-70:290`,
		frame: 30
	}
} satisfies Record<string, Scenario>;
