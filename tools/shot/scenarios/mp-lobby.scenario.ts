import type { Scenario } from './common.ts';

export const order = 903;

/** The lobby's own page over scripted players (`?mplobbydemo=`, debug): no server, and no level behind it. */
const lobby = (players: 'alone' | 'three') => ({
	query: `intro=0&mplobbydemo=${players}`,
	frame: 30,
	hud: true
});

export default {
	'mp-lobby-alone': {
		about: 'The multiplayer lobby (#4494) with nobody else in it yet',
		...lobby('alone')
	},
	'mp-lobby-three': {
		about: 'The multiplayer lobby with three players, one still loading, and some chat',
		...lobby('three')
	},
	'mp-lobby-phone': {
		about: 'mp-lobby-three on a phone held upright',
		device: 'phone',
		...lobby('three')
	},
	'mp-lobby-phone-landscape': {
		about: 'mp-lobby-three on a phone held sideways',
		device: 'phone-landscape',
		...lobby('three')
	}
} satisfies Record<string, Scenario>;
