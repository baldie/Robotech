import { type Scenario } from './common.ts';

export const order = 1020;

export default {
	'deck-gear': {
		about:
			'The Fighter parked on the Prometheus at the title, from the side, low (#2500): the nose and main tyres on the deck',
		query: '',
		frame: 10,
		camera: 'craft,17,~90,1,-1.4'
	},
	'deck-gear-launch': {
		about: 'The same Fighter on the catapult stroke (#2500): still at that height over the deck',
		query: '',
		frameMs: 48,
		// The press on frame 5, 4 s of deck move, then about 0.4 s into the throw.
		frame: 97,
		steps: [{ frame: 5, press: ['Space'] }],
		camera: 'craft,17,~90,1,-1.4'
	}
} satisfies Record<string, Scenario>;
