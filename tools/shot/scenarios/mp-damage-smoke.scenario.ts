import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 911;

/**
 * Another player's damaged Veritech (`?mpghosts=1&mpghostpark=on`, debug) 17 m
 * to the right of yours, damaged as yours is (#3038): both should smoke.
 */
const GHOST = '&mpghosts=1&mpghostpark=on';

export default {
	'mp-smoke-flown': {
		about: "Another player's damaged Battloid smoking beside yours (#3038)",
		query: `${SHOT_CITY}&at=guardianstreet&shothull=1${GHOST}`,
		frameMs: 48,
		frame: 60,
		camera: 'craft,48,~180,4'
	},
	'mp-smoke-parked': {
		about: "Another player's damaged Veritech smoking with its pilot out, beside yours (#3038)",
		query: `${SHOT_CITY}&at=chase&repairpose=1${GHOST}`,
		frameMs: 48,
		frame: 60,
		camera: 'craft,48,~180,-10'
	},
	'mp-smoke-repaired': {
		about: 'The same two once repaired: neither smokes (#3038)',
		query: `${SHOT_CITY}&at=chase&repairpose=1${GHOST}`,
		steps: [{ frame: 20, down: ['KeyF'] }],
		frameMs: 48,
		frame: 200,
		camera: 'craft,48,~180,-10'
	}
} satisfies Record<string, Scenario>;
