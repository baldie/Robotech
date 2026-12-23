import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 444;

export default {
	'gun-brass-fallen': {
		about:
			'GU-11 brass and a falling building (#2721): a Guardian fires on a roof as the building rumbles, and the brass goes down with it onto the rubble, none left in the air',
		query: `${SHOT_CITY}&at=roofplant&shotruin=near:rubble&death=off`,
		// 100 ms frames: fired from 0.5 to 3 s, down from 4 to 7.5 s, its dust gone by 15 s.
		frameMs: 100,
		steps: [
			{ frame: 5, down: ['KeyQ'] },
			{ frame: 30, up: ['KeyQ'] }
		],
		frame: 150,
		// Over the craft, now on the wreck: the air at the roof's old height, where the brass lay.
		camera: 'craft,18,~20,-12,8'
	}
} satisfies Record<string, Scenario>;
