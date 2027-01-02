import { EARTH, type Scenario } from './common.ts';

export const order = 1615;

/**
 * A Scout ahead of a speeding Cyclone raises its claw early as a warning (#4574):
 * riding straight down the main street toward a pack of 3 (`?shotbunch=3`) with the
 * throttle floored (`ShiftLeft`), from the chase camera. Only the Scout on your line
 * raises its claw high while the flanking Scouts hold back.
 */
const leadClaw = (about: string, frame: number): Scenario => ({
	about: `${about} (#4574)`,
	query: `${EARTH}&saddlegun=off&shotbunch=3`,
	steps: [{ frame: 2, down: ['ShiftLeft'] }],
	frame,
	frameMs: 1000 / 30,
	hud: true
});

export default {
	'earth-scout-lead-claw': leadClaw(
		'Scout ahead of the speeding Cyclone with its claw raised high (~16 m out, chase camera)',
		70
	),
	'earth-scout-lead-claw-close': leadClaw(
		'Scout ahead of the speeding Cyclone, raised claw close (~9 m out, chase camera)',
		74
	)
} satisfies Record<string, Scenario>;
