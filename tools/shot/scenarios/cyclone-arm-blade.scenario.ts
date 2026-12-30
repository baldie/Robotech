import { EARTH, type Scenario } from './common.ts';

export const order = 1590;

/**
 * The arm blade (#3817, Experimental): transform on the Cyclone, sprint down the street at
 * one Scout that is coming, and press Fire as it goes by: it cuts at about frame 72, four steps
 * of the run a frame. Transform waits till the armour's file is in, or its old form is drawn.
 */
const blade = (
	about: string,
	frame: number,
	on: boolean,
	camera = 'pilot,5.5,~-20,-16'
): Scenario => ({
	about: `${about} (#3817)`,
	query: `${EARTH}&saddlegun=off&shotbunch=1${on ? '&armblade=on' : ''}`,
	steps: [
		{ frame: 6, down: ['KeyX'] },
		{ frame: 7, up: ['KeyX'] },
		{ frame: 23, down: ['KeyW', 'ShiftLeft'] },
		{ frame: 70, down: ['KeyQ'] },
		{ frame: 75, up: ['KeyQ'] }
	].filter((s) => s.frame < frame),
	frame,
	frameMs: 1000 / 15,
	camera
});

export default {
	'cyclone-arm-blade': blade('Arm blade on: the slash, gliding past a Scout', 73, true),
	'cyclone-arm-blade-past': blade('Arm blade on: gliding on, the Scout cut down', 80, true),
	'cyclone-arm-blade-off': blade('Arm blade off: the same press fires the gun', 73, false)
} satisfies Record<string, Scenario>;
