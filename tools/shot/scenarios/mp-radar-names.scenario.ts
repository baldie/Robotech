import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 915;

/** On foot with four scripted players flying round you (`mpghosts=4`, debug): their dots on the radar. */
const MATES = `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250&mpghosts=4`;

export default {
	'mp-radar-small': {
		about: "Multiplayer on foot (#3004): the small radar, the other players' dots without names",
		query: MATES,
		frameMs: 48,
		frame: 40,
		hud: true
	},
	'mp-radar-names': {
		about:
			"Multiplayer on foot (#3004): the radar's button held, each other player's name over their dot; `--frames` shows them move",
		query: MATES,
		frameMs: 48,
		steps: [{ frame: 28, down: ['KeyQ'] }],
		frame: 44,
		hud: true
	},
	'mp-radar-names-phone': {
		about: 'mp-radar-names on a phone: a finger held on the radar',
		query: MATES,
		device: 'phone',
		frameMs: 48,
		steps: [{ frame: 28, touch: { at: '#radar' } }],
		frame: 44,
		hud: true
	}
} satisfies Record<string, Scenario>;
