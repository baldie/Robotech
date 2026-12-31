import { EARTH, type Scenario } from './common.ts';

export const order = 1730;

/**
 * Thrown by an Invid Shock Trooper (#4073): `?shottrooper=4` stands one right in front of
 * the rider, and nobody presses anything. The cameras look at the rider alone, away from it.
 */
const thrown = (about: string, frame: number, camera: string | null): Scenario => ({
	about: `${about} (#4073)`,
	query: `${EARTH}&saddlegun=off&shottrooper=4`,
	frame,
	...(camera ? { camera } : { hud: true })
});

export default {
	'earth-thrown-air': thrown('Thrown by a Shock Trooper: in the air', 240, 'pilot,4,~100,-8'),
	'earth-thrown-down': thrown('...down where the throw left them', 310, 'pilot,4,~100,-25'),
	'earth-thrown-up': thrown('...on their feet again', 375, 'pilot,4,~100,-12'),
	'earth-thrown-held': thrown('Held, as the player sees it: for the builder alone', 120, null)
} satisfies Record<string, Scenario>;
