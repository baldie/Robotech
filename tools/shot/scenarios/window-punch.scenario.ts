import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 30;

export default {
	'window-punch': {
		about:
			"Window dolls (#1483): a Battloid stood before a window doll presses Use; the punch-in cut from inside the room, behind the doll, about 1.4 s in, the doll on its way out to the fist. Add --frames for the cut's strip",
		query: `${SHOT_CITY}&windowdolls=on&at=windowdoll`,
		steps: [{ frame: 40, press: ['KeyF'] }],
		frame: 130
	}
} satisfies Record<string, Scenario>;
