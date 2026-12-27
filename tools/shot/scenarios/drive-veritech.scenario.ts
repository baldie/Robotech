import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1130;

export default {
	'drive-veritech': {
		about:
			'A van floored into the parked Guardian across its way (#1510): it stops against the leg, never through it and never shoving it; a spark where they met, the shield flaring as both take the ram',
		// The car nearest the craft (`?shotdrive=ram`), the Guardian's near leg 30 m off its nose.
		query: `${SHOT_CITY}&at=chase&death=off&shotdrive=ram`,
		frameMs: 48,
		steps: [{ frame: 2, down: ['ShiftLeft'] }],
		frame: 84,
		// The Guardian from in front, the car against its leg.
		camera: 'craft,26,~180,-12'
	}
} satisfies Record<string, Scenario>;
