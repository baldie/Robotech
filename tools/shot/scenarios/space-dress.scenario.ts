import { type Scenario } from './common.ts';

export const order = 212;

// The breach in the space chase: the torn hull and the wreckage that bursts out
// of it (#1023, #2456), from the same eye before the hull blows, just after,
// and once the pieces have stopped. `mission=blown` blows it on the first step.
const FRONT = '-1500:-630:-1135,620,166,-6';
const NEAR = 'intro=0&at=breach';

export default {
	'space-wreck-before': {
		about: 'The breach before the hull blows (#2456): plain hull, no wreckage',
		query: NEAR,
		frame: 20,
		camera: FRONT
	},
	'space-wreck-burst': {
		about: 'The hull just blown (#2456): wreckage bursting out of the hole',
		query: `${NEAR}&mission=blown`,
		frame: 40,
		camera: FRONT
	},
	'space-wreck-settled': {
		about: 'The wreckage at rest round the breach (#2456), the way in through it clear',
		query: `${NEAR}&mission=entry`,
		frame: 20,
		camera: FRONT
	},
	'space-wreck-flight': {
		about: 'Lined up on the open breach from the fighter’s own eye (#2456), the wreckage at rest',
		query: `${NEAR}&mission=entry`,
		frame: 30
	},
	'space-dress-title': {
		about:
			'The title over the parked fighter (#2457), the hardware on the Prometheus deck round it',
		query: '',
		frame: 10
	},
	'space-dress-deck': {
		about:
			'The Prometheus deck’s hardware (#2457) from the parked chase seat, the step before the catapult fires',
		query: '',
		// 48 ms frames, as the visual check's deck shot: the orbit is four seconds long.
		frameMs: 48,
		frame: 86,
		steps: [{ frame: 5, press: ['Space'] }]
	},
	'space-dress-run': {
		about: 'The Prometheus deck’s hardware (#2457) going by, 2 s into the takeoff run',
		query: '',
		frameMs: 48,
		frame: 130,
		steps: [{ frame: 5, press: ['Space'] }]
	},
	'space-dress-rim': {
		about:
			'The torn hull (#1023, #2456): the breach blown open, plates peeled up and struts bared round the wound',
		query: `${NEAR}&mission=entry`,
		frame: 20,
		camera: '-1500:-630:-1135,200,160,-8'
	}
} satisfies Record<string, Scenario>;
