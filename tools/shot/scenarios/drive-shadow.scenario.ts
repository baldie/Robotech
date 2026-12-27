import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1141;

/** Hatch 343 of city 5 (as drive-turn), from the game's own seat behind it. */
const CAR = {
	query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-918.1:0:337.4:2`,
	frameMs: 48
};
const IN = { frame: 6, press: ['KeyF'] };
const GO = { frame: 9, down: ['ShiftLeft'] };
const STOPPED = { ...CAR, steps: [IN], frame: 28 };
const STRAIGHT = { ...CAR, steps: [IN, GO], frame: 34 };
const TURN = { ...CAR, steps: [IN, GO, { frame: 26, down: ['KeyD'] }], frame: 34 };

export default {
	'drive-shadow-stopped': {
		about: "The driven car's shadow (#2766), stopped, from the driving seat's own camera",
		...STOPPED
	},
	'drive-shadow-straight': {
		about: "The driven car's shadow (#2766), driving straight",
		...STRAIGHT
	},
	'drive-shadow-turn': {
		about: "The driven car's shadow (#2766), turning right",
		...TURN
	},
	'drive-shadow-stopped-phone': {
		about: "The driven car's shadow (#2766) on a phone, stopped",
		...STOPPED,
		device: 'phone'
	},
	'drive-shadow-straight-phone': {
		about: "The driven car's shadow (#2766) on a phone, driving straight",
		...STRAIGHT,
		device: 'phone'
	},
	'drive-shadow-turn-phone': {
		about: "The driven car's shadow (#2766) on a phone, turning right",
		...TURN,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
