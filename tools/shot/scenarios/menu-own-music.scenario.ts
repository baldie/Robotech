import { type Scenario } from './common.ts';

export const order = 1731;

const FILLED_FILES = [
	{ selector: 'input.own-music-slot-input[data-moment="cityIntruders"]', name: 'city_battle.mp3' },
	{
		selector: 'input.own-music-slot-input[data-moment="earthCalm"]',
		name: 'quiet_town.ogg',
		mimeType: 'audio/ogg'
	},
	{ selector: 'input.own-music-slot-input[data-moment="earthDanger"]', name: 'boss_alarm.mp3' }
];

export default {
	'menu-own-music': {
		about: "The menu's Play your own music slots (#3744), open and empty with David's placeholders",
		query: 'intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: '#own-music-pick' }
		],
		frame: 20,
		hud: true
	},
	'menu-own-music-filled': {
		about: "The menu's Play your own music slots (#3744), open with some slots filled on desktop",
		query: 'intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: '#own-music-pick' },
			{ frame: 16, files: FILLED_FILES }
		],
		frame: 22,
		hud: true
	},
	'menu-own-music-phone': {
		about: "The menu's Play your own music slots (#3744) on an upright phone, open and empty",
		query: 'intro=0',
		device: 'phone',
		steps: [
			{ frame: 10, tap: '#menu' },
			{ frame: 14, click: '#own-music-pick' }
		],
		frame: 20,
		hud: true
	},
	'menu-own-music-phone-filled': {
		about:
			"The menu's Play your own music slots (#3744) on an upright phone, with some slots filled",
		query: 'intro=0',
		device: 'phone',
		steps: [
			{ frame: 10, tap: '#menu' },
			{ frame: 14, click: '#own-music-pick' },
			{ frame: 16, files: FILLED_FILES }
		],
		frame: 22,
		hud: true
	}
} satisfies Record<string, Scenario>;
