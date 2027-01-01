import { EARTH, type Scenario } from './common.ts';

export const order = 1732;

export default {
	'earth-invid-chips': {
		about:
			'Chips off an Invid the hand blaster hurts and does not kill (#4333); its body is not in yet so early on',
		query: `${EARTH}&saddlegun=off&shotbleed=-10:0:180&shotpilot=0:0:0:-90`,
		camera: '-10:1.2:0,6,-90,-8',
		steps: [{ frame: 4, press: ['KeyZ'] }],
		frame: 8,
		frameMs: 32
	}
} satisfies Record<string, Scenario>;
