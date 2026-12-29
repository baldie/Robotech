import { EARTH, type Scenario } from './common.ts';

export const order = 1586;

/** The Cyclone's wheelie (#3235): flat out from frame 5, then `then` from frame 66. */
const ride = (
	about: string,
	then: Scenario['steps'],
	{ on = true, frame = 108, camera = 'pilot,4.5,~100,-4' as string | null } = {}
): Scenario => ({
	about,
	query: `${EARTH}&scout=off&shotdrive=whole${on ? '' : '&wheelie=off'}`,
	steps: [{ frame: 5, down: ['ShiftLeft'] }, ...(then ?? [])],
	frame,
	...(camera ? { camera } : { hud: true })
});
const pull: NonNullable<Scenario['steps']> = [{ frame: 66, down: ['KeyS'] }];
/** Pulled on till it goes over (#3378), then hands off. */
const over = [...pull, { frame: 184, up: ['KeyS', 'ShiftLeft'] }];
const brake: Scenario['steps'] = [{ frame: 66, up: ['ShiftLeft'], down: ['KeyS'] }];

export default {
	'cyclone-wheelie': ride(
		'The Cyclone with its front wheel pulled up, from the side (#3235)',
		pull
	),
	'cyclone-wheelie-seat': ride('The Cyclone’s wheelie from its own chase seat (#3235)', pull, {
		camera: null
	}),
	'cyclone-wheelie-brake': ride(
		'The Cyclone braking hard, its back wheel light, from the side (#3235)',
		brake,
		{ frame: 78 }
	),
	'cyclone-wheelie-launch': ride(
		'Transform with the front wheel up: thrown high, changing on the way (#3378)',
		[...pull, { frame: 106, up: ['KeyS'], down: ['KeyX'] }, { frame: 109, up: ['KeyX'] }],
		{ frame: 146, camera: 'pilot,16,~100,-4' }
	),
	'cyclone-wheelie-over': ride(
		'Pulled on past the balance: over backward, its rider thrown clear (#3378)',
		over,
		{ frame: 192, camera: 'pilot,7,~100,-8' }
	),
	'cyclone-wheelie-down': ride(
		'After going over: the Cyclone on its side, its rider on their feet (#3378)',
		over,
		{ frame: 280, camera: 'pilot,9,~130,-14' }
	),
	'cyclone-wheelie-off': ride(
		'The same hands with the wheelie toggled off: it brakes (#3235)',
		pull,
		{ on: false }
	)
} satisfies Record<string, Scenario>;
