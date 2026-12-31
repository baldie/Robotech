import { EARTH, type Scenario } from './common.ts';

export const order = 1730;

/**
 * Thrown by an Invid Shock Trooper (#4073): `?shottrooper=4` stands one right in front of
 * the rider, and nobody presses anything, four steps of the run a frame. The cameras look
 * past the rider the way they were thrown, with it behind them.
 */
const thrown = (about: string, frame: number, camera: string | null): Scenario => ({
	about: `${about} (#4073)`,
	query: `${EARTH}&saddlegun=off&shottrooper=4`,
	frame,
	frameMs: 1000 / 15,
	...(camera ? { camera } : { hud: true })
});

export default {
	'earth-thrown-air': thrown('Thrown by a Shock Trooper: in the air', 62, 'pilot,4,~140,-8'),
	'earth-thrown-down': thrown('...down where the throw left them', 78, 'pilot,3.5,~125,-25'),
	'earth-thrown-up': thrown('...on their feet again', 100, 'pilot,4,~140,-12'),
	'earth-thrown-held': thrown('Held, as the player sees it: for the builder alone', 30, null)
} satisfies Record<string, Scenario>;
