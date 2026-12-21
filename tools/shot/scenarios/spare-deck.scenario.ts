import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 385;

/** Calm: no wave and no roaming foe, so the lights stay as the spare finds them. */
const CALM = `${SHOT_CITY}&at=chase&unhangar=on&waves=off&roam=off`;

export default {
	'spare-deck': {
		about:
			'The spare Veritech waiting on the lowered deck of the hangar furthest from where the machine went down (#1774, `?spare=deck`): a Fighter on its wheels, the pilot on foot in the hall looking at it',
		query: `${CALM}&spare=deck`,
		frame: 30,
		hud: true
	},
	'spare-deck-street': {
		about:
			"The spare's mark from the street (#2335): the spare down on the lowered deck, the pilot across the road from its depot (cityseed 5's furthest hangar); the orange icon over the depot's blast door, not at the pilot's feet",
		query: `${CALM}&spare=deck&shotpilot=830:0:-400:150`,
		frame: 30,
		hud: true
	},
	'spare-deck-aboard': {
		about:
			"Aboard the spare on the lowered deck (#1774, `?spare=deckin`): the street door shut over it, the prompt's hold F rides the deck up",
		query: `${CALM}&spare=deckin`,
		frame: 30,
		hud: true
	},
	'spare-ride-up': {
		about:
			'The spare riding the deck up (#1774): F held, seen from the street: the door slides open over the shaft first, the deck still under it',
		query: `${CALM}&spare=deckin`,
		steps: [{ frame: 30, down: ['KeyF'] }],
		frame: 30 + Math.round((350 + 1400 + 4000) / 48),
		frameMs: 48,
		camera: 'craft,40,~150,-20'
	},
	'spare-top': {
		about:
			'The spare at the top of the lift (#1774): on the street, its nose down the longest clear run, the takeoff line in the HUD',
		query: `${CALM}&spare=deckin`,
		steps: [{ frame: 30, down: ['KeyF'] }],
		frame: 30 + Math.round((350 + 1400 + 7000 + 1500) / 48),
		frameMs: 48,
		hud: true
	}
} satisfies Record<string, Scenario>;
