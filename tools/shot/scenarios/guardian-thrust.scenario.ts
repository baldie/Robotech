import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 31;

/**
 * Flying low down the lane, X turns it to Guardian in the air, and boost
 * (Shift) then holds it up: hovering. On the street boost is the dash instead.
 */
const HOVER = [
	{ frame: 5, press: ['KeyX'] },
	{ frame: 8, down: ['ShiftLeft'] }
];

export default {
	'guardian-hover': {
		about:
			'Guardian hovering (#2245): boost held, no forward stick, seen from behind. The foot jets show the lift; the two upper (FAST pack) nozzles stay dark',
		query: `${SHOT_CITY}&at=street`,
		steps: HOVER,
		frame: 90,
		camera: 'craft,22,~20,10'
	},
	'guardian-thrust': {
		about:
			'Guardian thrusting forward (#2245): hovering on boost with W held, seen from behind. Both upper (FAST pack) nozzles fire backwards while the foot jets keep the lift',
		query: `${SHOT_CITY}&at=street`,
		steps: [...HOVER, { frame: 60, down: ['KeyW'] }],
		frame: 90,
		camera: 'craft,22,~20,10'
	}
} satisfies Record<string, Scenario>;
