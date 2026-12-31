import { EARTH, type Scenario } from './common.ts';

export const order = 1592.8;

/** The Cyclone parked by the start, and the rider let fall over it from an upstairs floor's height and a jump. */
const BIKE = { x: -291.5, z: -1.5 };
const falls = (
	about: string,
	frame: number,
	camera: string | null,
	beside = 0,
	on = true
): Scenario => ({
	about: `${about} (#4263)`,
	query: `${EARTH}&scout=off${on ? '&saddlejump=on' : ''}&shotpilot=${BIKE.x}:5.4:${(BIKE.z + 0.2 + beside).toFixed(1)}:90`,
	frame,
	frameMs: 1000 / 60,
	...(camera ? { camera } : { hud: true })
});
const at = `${BIKE.x}:1.1:${BIKE.z},4,20,-6`;

export default {
	'cyclone-saddle-drop': falls('Falling onto the parked Cyclone: down into the saddle', 60, at),
	'cyclone-saddle-drop-sat': falls('...in it, the bike down on its springs', 66, at),
	'cyclone-saddle-drop-chase': falls('...as the player sees it', 60, null),
	'cyclone-saddle-drop-beside': falls(
		'Coming down beside it: on their feet, Get on offered',
		75,
		null,
		0.9
	)
} satisfies Record<string, Scenario>;
