import { type Scenario } from './common.ts';

export const order = 1731;

/** A click on the line under the button: it only brings the section into view. */
const TO_MUSIC = '#own-music-about';

export default {
	'menu-own-music': {
		about: "The menu's Play your own music (#3581), nothing picked yet: Pick files beside it",
		query: 'intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: TO_MUSIC }
		],
		frame: 20,
		hud: true
	},
	'menu-own-music-phone': {
		about: "The menu's Play your own music (#3581) on an upright phone, nothing picked yet",
		query: 'intro=0',
		device: 'phone',
		steps: [
			{ frame: 10, tap: '#menu' },
			{ frame: 14, click: TO_MUSIC }
		],
		frame: 20,
		hud: true
	}
} satisfies Record<string, Scenario>;
