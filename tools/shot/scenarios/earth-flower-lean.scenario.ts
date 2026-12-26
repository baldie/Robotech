import { EARTH, type Scenario } from './common.ts';

export const order = 1714;

export default {
	'earth-flower-lean': {
		about: 'The street’s Flower of Life (#3228), every flower turned to the pilot stood by it',
		query: `${EARTH}&scout=off&shotflower=0:ripe`,
		camera: '-71.1:1.3:-3.2,7,95,4',
		frame: 50,
		frameMs: 100
	},
	'earth-flower-lean-far': {
		about: 'The same one (#3228) with nobody by it, its flowers facing every way',
		query: `${EARTH}&scout=off&shotflower=0:ripe&shotpilot=-71.1:0:-14:0`,
		camera: '-71.1:1.3:-3.2,7,95,4',
		frame: 50,
		frameMs: 100
	},
	'earth-flower-lean-eyes': {
		about: 'The same one (#3228) as the pilot sees it, its flowers turned to them',
		query: `${EARTH}&scout=off&shotflower=0:ripe`,
		frame: 50,
		frameMs: 100,
		hud: true
	}
} satisfies Record<string, Scenario>;
