import { EARTH, type Scenario } from './common.ts';

export const order = 1584;

/** The Cyclone in armour (#3303) from its right side, stood up by frame 60 and going by `keys` from 90. */
const side = (
	keys: string[],
	about: string,
	camera: string | null = 'pilot,4.2,~90,-3'
): Scenario => ({
	about,
	query: `${EARTH}&scout=off&shotdrive=whole`,
	steps: [
		{ frame: 6, down: ['KeyX'] },
		{ frame: 9, up: ['KeyX'] },
		...(keys.length ? [{ frame: 90, down: keys }] : [])
	],
	frame: 138,
	...(camera ? { camera } : { hud: true })
});

export default {
	'cyclone-armour-side-stands': side([], 'The Cyclone in armour, standing, from the side (#3303)'),
	'cyclone-armour-side-jogs': side(
		['KeyW'],
		'The Cyclone in armour at a jog, from the side (#3303)'
	),
	'cyclone-armour-side-sprints': side(
		['KeyW', 'ShiftLeft'],
		'The Cyclone in armour at a sprint, from the side (#3303)'
	),
	'cyclone-armour-sprints-aside': side(
		['KeyD', 'ShiftLeft'],
		'The Cyclone in armour sprinting to its right, from the front (#3303)',
		'pilot,4.2,~180,-3'
	),
	'cyclone-armour-sprint-camera': side(
		['KeyW', 'ShiftLeft'],
		'The Cyclone in armour at a sprint, from its own camera (#3303)',
		null
	)
} satisfies Record<string, Scenario>;
