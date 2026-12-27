import { EARTH, type Scenario } from './common.ts';

export const order = 1588;

/** The Cyclone in armour gliding at a sprint (#3393): stood up by frame 60, off at 90, then `more`. */
const glide = (
	about: string,
	frame: number,
	camera: string,
	more: NonNullable<Scenario['steps']> = []
): Scenario => ({
	about,
	query: `${EARTH}&scout=off&shotdrive=whole`,
	steps: [
		{ frame: 6, down: ['KeyX'] },
		{ frame: 9, up: ['KeyX'] },
		{ frame: 90, down: ['KeyW', 'ShiftLeft'] },
		...more
	],
	frame,
	camera
});
const TURN: NonNullable<Scenario['steps']> = [{ frame: 126, down: ['KeyD'] }];
const STOP: NonNullable<Scenario['steps']> = [{ frame: 126, up: ['KeyW', 'ShiftLeft'] }];

export default {
	'cyclone-hover-starts': glide(
		'Lifting into its glide, from the side (#3393)',
		96,
		'pilot,4.2,~90,-3'
	),
	'cyclone-hover-behind': glide(
		'Gliding at a sprint, from behind (#3393)',
		138,
		'pilot,4.6,~12,-6'
	),
	'cyclone-hover-turns': glide(
		'Gliding round to its right, from behind (#3393)',
		140,
		'pilot,4.6,~12,-6',
		TURN
	),
	'cyclone-hover-stops': glide(
		'Its feet easing down as it stops, from the side (#3393)',
		152,
		'pilot,4.2,~90,-3',
		STOP
	),
	'cyclone-hover-stood': glide(
		'Stood again after its glide, its jets out (#3393)',
		185,
		'pilot,4.2,~90,-3',
		STOP
	)
} satisfies Record<string, Scenario>;
