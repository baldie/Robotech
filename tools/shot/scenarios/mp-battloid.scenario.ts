import type { Step } from '../../visual/capture.ts';
import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 904;

/**
 * Another player's Battloid (`?mpghosts=1&mpghostpark=on`, debug) 17 m to the
 * right of yours, doing what yours does (#3006): at ease, a car over its head,
 * the windup and the follow-through. The car yours lifts is drawn in its hand;
 * once thrown, it flies from yours.
 */
const GHOST = '&mpghosts=1&mpghostpark=on';
const STREET = `${SHOT_CITY}&at=backtohull&death=off&shotcarside=9${GHOST}`;
const IDLE = `${SHOT_CITY}&at=guardianstreet&death=off${GHOST}`;
const LIFT: Step[] = [{ frame: 10, press: ['KeyF'] }];
const HURL: Step[] = [...LIFT, { frame: 30, down: ['KeyQ'] }, { frame: 32, up: ['KeyQ'] }];
/** Both from in front, yours on the right of the picture. */
const BOTH = 'craft,48,~180,4';

const thrown = (about: string, frame: number, steps = HURL): Scenario => ({
	about,
	query: STREET,
	frameMs: 50,
	steps,
	frame,
	camera: BOTH
});

export default {
	'mp-battloid-idle': {
		about: "Another player's Battloid at ease beside yours (#3006, #2885)",
		query: IDLE,
		frameMs: 200,
		steps: [
			{ frame: 2, down: ['KeyX'] },
			{ frame: 5, up: ['KeyX'] }
		],
		frame: 20,
		camera: BOTH
	},
	'mp-battloid-walk': {
		about: "Another player's Battloid walking beside yours on the wide boulevard (#3646)",
		query: IDLE,
		frameMs: 100,
		steps: [
			{ frame: 2, down: ['KeyX'] },
			{ frame: 8, up: ['KeyX'] },
			{ frame: 22, down: ['KeyW'] }
		],
		frame: 31,
		camera: 'craft,48,~198,5'
	},
	'mp-battloid-crouch': {
		about: "Another player's Battloid kneeling on one knee beside yours (#3646, #689)",
		query: IDLE,
		frameMs: 100,
		steps: [
			{ frame: 2, down: ['KeyX'] },
			{ frame: 8, up: ['KeyX'] },
			{ frame: 22, down: ['KeyC'] }
		],
		frame: 30,
		camera: BOTH
	},
	'mp-battloid-hold': thrown(
		"Another player's Battloid holding a car over its head (#3006, #2843)",
		26,
		LIFT
	),
	'mp-battloid-windup': thrown("Another player's Battloid winding up to throw (#3006)", 38),
	'mp-battloid-follow': thrown("Another player's Battloid following through (#3006, #2886)", 45)
} satisfies Record<string, Scenario>;
