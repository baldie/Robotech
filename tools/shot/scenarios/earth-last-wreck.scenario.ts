import { EARTH, type Scenario } from './common.ts';

export const order = 4018;

/** Your last wreck (#4018, `?lastwreck=on`): the burnt-out Cyclone a lost run leaves the next. */
const at = (state: string, about: string, camera: string, frame: number): Scenario => ({
	about: `${about} (#4018)`,
	query: `${EARTH}&scout=off&lastwreck=on&shotscrap=cyclone${state}`,
	frameMs: 100,
	steps: [],
	frame,
	camera
});

export default {
	'earth-last-wreck': at('', 'Your last wreck, its scrap shining', 'pilot,0,~0,-34', 40),
	'earth-last-wreck-far': at(
		':far',
		'Your last wreck from across the street',
		'pilot,2.4,~20,-12',
		40
	),
	'earth-last-wreck-empty': at(':empty', 'Your last wreck, salvaged', 'pilot,0,~0,-34', 20)
} satisfies Record<string, Scenario>;
