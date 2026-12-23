import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 444;

export default {
	'gun-brass-fallen': {
		about:
			'GU-11 brass and a falling building (#2721): a Guardian fires on a roof as the building rumbles, and the brass goes down with it onto the rubble, none left in the air',
		query: `${SHOT_CITY}&at=roofplant&shotruin=near:rubble&death=off`,
		steps: [
			{ frame: 10, down: ['KeyQ'] },
			{ frame: 100, up: ['KeyQ'] }
		],
		// 4 s of rumble, 3.5 s of sinking, then settled.
		frame: 500,
		camera: 'craft,30,~60,-10'
	}
} satisfies Record<string, Scenario>;
