import { type Scenario } from './common.ts';

export const order = 210;

// The Prometheus deck strobes (#2142, Moderate spacing since #2339). The launch
// press lands on frame 5; the deck orbit runs 4 s (240 frames), then the catapult.
export default {
	'deck-strobes-orbit': {
		about: 'Deck strobes (#2142, #2339) late in the opening orbit, the game’s own eye',
		query: '',
		frame: 200,
		steps: [{ frame: 5, press: ['Space'] }],
		// Reduced motion holds the strobes steady: the card is about their pulse.
		motion: true
	},
	'deck-strobes-launch': {
		about: 'Deck strobes (#2142, #2339) on the catapult stroke, the game’s own eye',
		query: '',
		frame: 265,
		steps: [{ frame: 5, press: ['Space'] }],
		// Reduced motion holds the strobes steady: the card is about their pulse.
		motion: true
	}
} satisfies Record<string, Scenario>;
