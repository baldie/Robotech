import { EARTH, type Scenario } from './common.ts';

export const order = 1587;

/** Skid into armour (#3372): flat out from frame 5, Transform at 66, `frame` as asked. */
const ride = (
	about: string,
	frame: number,
	camera: string | null = 'pilot,5,~90,-5',
	more = '&skid=on',
	steps: NonNullable<Scenario['steps']> = []
): Scenario => ({
	about,
	query: `${EARTH}&scout=off&shotdrive=whole${more}`,
	steps: [
		{ frame: 5, down: ['ShiftLeft'] },
		{ frame: 66, up: ['ShiftLeft'], down: ['KeyX'] },
		{ frame: 69, up: ['KeyX'] },
		...steps
	],
	frame,
	...(camera ? { camera } : { hud: true })
});
const FIRE: NonNullable<Scenario['steps']> = [{ frame: 100, down: ['KeyQ'] }];

export default {
	'cyclone-skid-folding': ride('Half way into armour, still flying along (#3372)', 90),
	'cyclone-skid': ride('Skidding to a stop on its boots, from the side (#3372)', 124),
	'cyclone-skid-seat': ride(
		'The same skid from its own camera, firing (#3372)',
		124,
		null,
		'&skid=on',
		FIRE
	),
	'cyclone-skid-sand': {
		about: 'Skidding over the sand, its boots raising dust (#3372)',
		query: `${EARTH}&at=edge&scout=off&shotdrive=whole&skid=on`,
		steps: [
			{ frame: 5, down: ['ShiftLeft'] },
			{ frame: 130, up: ['ShiftLeft'], down: ['KeyX'] },
			{ frame: 132, up: ['KeyX'] }
		],
		frame: 168,
		frameMs: 33,
		camera: 'pilot,8,~110,-6'
	},
	'cyclone-skid-off': ride(
		'The same press with the toggle off: it is still braking (#3372)',
		124,
		'pilot,5,~90,-5',
		''
	)
} satisfies Record<string, Scenario>;
