import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 903;

/**
 * Your Veritech and another seat's parked off its right wing in the same form,
 * under the same light (#2839, `?mpghostpark=on`, debug): yours is the one in
 * the middle of the frame. `--query` with `craftcel=off` is the paint before.
 */
const PAIR = 'mpghosts=1&mpghostpark=on&death=off';

export default {
	'veritech-cel-fighter': {
		about:
			"Two Fighters landed side by side (#2839): yours and another player's, in the same cel bands",
		query: `${SHOT_CITY}&at=landing&${PAIR}`,
		frameMs: 200,
		frame: 40,
		steps: [{ frame: 1, down: ['ArrowDown'] }],
		camera: 'craft,30,~170,-28'
	},
	'veritech-cel-guardian': {
		about: 'The same pair as Guardians, stood in the street (#2839)',
		query: `${SHOT_CITY}&at=guardianstreet&${PAIR}`,
		frameMs: 200,
		frame: 16,
		camera: 'craft,24,~150,-10'
	},
	'veritech-cel-battloid': {
		about: 'The same pair as Battloids, just transformed up out of Guardian (#2839)',
		query: `${SHOT_CITY}&at=guardianstreet&${PAIR}`,
		frameMs: 200,
		frame: 16,
		steps: [
			{ frame: 2, down: ['KeyX'] },
			{ frame: 5, up: ['KeyX'] }
		],
		camera: 'craft,24,~150,-4'
	}
} satisfies Record<string, Scenario>;
