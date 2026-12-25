import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 912;

/**
 * A teammate whose page has stalled (`mpghoststall=on`, debug) as you see them
 * (#3049): faded, off your right wing, and one still playing off your left.
 */
const GHOSTS = '&death=off&mpghosts=2&mpghostpark=on&mpghoststall=on';

export default {
	'mp-stalled-fighter': {
		about: 'A stalled teammate’s Fighter, faded, beside yours and one still playing (#3049)',
		query: `${SHOT_CITY}&at=chase${GHOSTS}`,
		frameMs: 48,
		frame: 25,
		camera: 'craft,48,~200,-12'
	},
	'mp-stalled-battloid': {
		about: 'The same three as Battloids in the street (#3049)',
		query: `${SHOT_CITY}&at=guardianstreet${GHOSTS}`,
		frameMs: 200,
		steps: [
			{ frame: 2, down: ['KeyX'] },
			{ frame: 5, up: ['KeyX'] }
		],
		frame: 20,
		camera: 'craft,48,~180,4'
	},
	'mp-stalled-pilot': {
		about: 'A stalled teammate’s pilot on foot, faded, the repair kit in hand (#3049)',
		query: `${SHOT_CITY}&at=chase&repairpose=1&shotpilot=-711.5:0.25:48.5:270${GHOSTS}`,
		frameMs: 48,
		frame: 34,
		camera: '-711.5:1:65.5,3,-35,-8'
	}
} satisfies Record<string, Scenario>;
