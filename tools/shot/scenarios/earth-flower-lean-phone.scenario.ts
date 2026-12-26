import { EARTH, type Scenario } from './common.ts';

export const order = 1715;

export default {
	'earth-flower-lean-phone': {
		about:
			'The street’s Flower of Life (#3228), every flower turned to the pilot stood by it, on a phone',
		query: `${EARTH}&scout=off&shotflower=0:ripe`,
		camera: '-71.1:1.3:-3.2,7,95,4',
		frame: 50,
		frameMs: 100,
		device: 'phone'
	},
	'earth-flower-lean-eyes-phone': {
		about: 'The same one (#3228) as the pilot sees it, its flowers turned to them, on a phone',
		query: `${EARTH}&scout=off&shotflower=0:ripe`,
		frame: 50,
		frameMs: 100,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
