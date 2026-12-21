import { type Scenario } from './common.ts';

export const order = 210;

// The Prometheus deck strobes (#2142) for card #2269 (#2276): add
// `--query strobespacing=moderate|dense` for options B and C. The launch press
// lands on frame 5; the deck orbit runs 4 s (240 frames), then the catapult.
export default {
	'deck-strobes-orbit': {
		about:
			'Deck strobes (#2142, card #2269) late in the opening orbit, the game’s own eye; --query strobespacing=moderate|dense for B and C',
		query: 'deckstrobes=on',
		frame: 200,
		steps: [{ frame: 5, press: ['Space'] }],
		// Reduced motion holds the strobes steady: the card is about their pulse.
		motion: true
	},
	'deck-strobes-launch': {
		about:
			'Deck strobes (#2142, card #2269) on the catapult stroke, the game’s own eye; --query strobespacing=moderate|dense for B and C',
		query: 'deckstrobes=on',
		frame: 265,
		steps: [{ frame: 5, press: ['Space'] }],
		// Reduced motion holds the strobes steady: the card is about their pulse.
		motion: true
	}
} satisfies Record<string, Scenario>;
