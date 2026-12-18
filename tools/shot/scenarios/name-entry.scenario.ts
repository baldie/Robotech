import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 645;

/**
 * As collapse-mia, with 12 grunts down: the block falls 4 s on, the MIA stamp lands, the entry opens.
 * `?scores=off`: no shot reaches the relay; with the board off, any score opens the entry.
 */
const query = `${SHOT_CITY}&at=chase&shotpilot=room:kitchen&shotruin=near:rumbling&shotkills=12&scores=off`;

export default {
	'name-entry': {
		about:
			'The high score name entry (#1589): 12 grunts down (`?shotkills=12`), MIA in a collapsing building, the stamp, then the score and the name field',
		query,
		frameMs: 250,
		frame: 48,
		hud: true
	},
	'name-entry-refused': {
		about:
			'The vulgarity filter (#1589): `a$$` typed in the name entry and Enter pressed; refused with its reason, the name left as typed',
		query,
		frameMs: 250,
		steps: [{ frame: 48, press: ['a', 'Shift+Digit4', 'Shift+Digit4', 'Enter'] }],
		frame: 50,
		hud: true
	},
	'name-entry-tab': {
		about:
			'The name entry by keyboard (#1589, #1494): a name typed, then Tab twice from the field lands on Skip',
		query,
		frameMs: 250,
		steps: [{ frame: 48, press: ['M', 'a', 'x', 'Tab', 'Tab'] }],
		frame: 50,
		hud: true
	},
	'name-entry-phone': {
		about:
			'The name entry on a phone on its side (#1589): the stamp, the score, the field and both buttons on screen',
		query,
		frameMs: 250,
		frame: 48,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
