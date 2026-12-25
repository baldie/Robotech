import { EARTH, type Scenario } from './common.ts';

export const order = 1547;

export default {
	'earth-storm-town': {
		about: 'The sandstorm along the horizon, down the main street from where a run starts (#2899)',
		query: EARTH,
		frame: 30
	},
	'earth-storm-open': {
		about: 'The sandstorm from the open sand past the ruins, with room to fight before it (#2899)',
		query: `${EARTH}&shotpilot=380:1.4:300:52`,
		frame: 30
	},
	'earth-storm-edge': {
		about: 'Where the dust begins, looking in (#2899)',
		query: `${EARTH}&shotpilot=470:0:512:37`,
		frame: 30
	},
	'earth-storm-back': {
		about: 'Where the dust begins, looking back at the town, barely there (#2899)',
		query: `${EARTH}&shotpilot=470:0:512:222`,
		frame: 30
	},
	'earth-storm-inside': {
		about: 'Half way into the sandstorm, the dust closing in (#2899)',
		query: `${EARTH}&shotpilot=497:0:549:37`,
		frame: 30
	},
	'earth-storm-phone': {
		about: 'The sandstorm on a phone held sideways, with its fewer banks (#2899)',
		query: `${EARTH}&shotpilot=470:0:512:37`,
		frame: 30,
		device: 'phone-landscape'
	},
	'earth-storm-blind': {
		about: 'The heart of the sandstorm, where it turns you round unseen (#2899)',
		query: `${EARTH}&shotpilot=534:0:599:37`,
		frame: 30
	},
	'earth-storm-out': {
		about:
			'Run straight into the heart of the sandstorm and on: out again, facing the town (#2899)',
		query: `${EARTH}&shotpilot=540:0:605:37`,
		steps: [{ frame: 5, down: ['KeyW', 'ShiftLeft'] }],
		frame: 170,
		frameMs: 100
	}
} satisfies Record<string, Scenario>;
