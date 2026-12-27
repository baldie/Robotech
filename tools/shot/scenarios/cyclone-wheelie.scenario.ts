import { EARTH, type Scenario } from './common.ts';

export const order = 1586;

/** The Cyclone's wheelie (#3235): flat out from frame 5, then `then` from frame 66. */
const ride = (
	about: string,
	then: Scenario['steps'],
	{ on = true, frame = 88, camera = 'pilot,4.5,~100,-4' as string | null } = {}
): Scenario => ({
	about,
	query: `${EARTH}&scout=off&shotdrive=whole${on ? '&wheelie=on' : ''}`,
	steps: [{ frame: 5, down: ['ShiftLeft'] }, ...(then ?? [])],
	frame,
	...(camera ? { camera } : { hud: true })
});
const pull: Scenario['steps'] = [{ frame: 66, down: ['KeyS'] }];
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
	'cyclone-wheelie-off': ride(
		'The same hands with the wheelie toggled off: it brakes (#3235)',
		pull,
		{ on: false }
	)
} satisfies Record<string, Scenario>;
