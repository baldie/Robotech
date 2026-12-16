import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 750;

export default {
	'hangar-lift': {
		about:
			"The hangar's lift going down with the Guardian on it (#1479, `?unhangar=on`): the use held once the door is open, the deck sinking down the shaft",
		query: `${SHOT_CITY}&unhangar=on&at=hangar`,
		steps: [{ frame: 45, down: ['KeyF'] }],
		frame: 110,
		frameMs: 48,
		camera: '-966.2:0:-137.2,30,200,-55'
	}
} satisfies Record<string, Scenario>;
