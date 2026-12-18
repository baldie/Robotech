import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 30;

export default {
	'reach-in': {
		about:
			"Reaching in (#701, #2048): a Battloid stood before the record store's door presses Use; seen from its right, the gun side, about 1 s in with the hand at the opening. The free left hand reaches; the gun arm with the pod comes down to its side",
		query: `${SHOT_CITY}&at=reach&shotcam=craft,18,~270,-10`,
		steps: [{ frame: 20, press: ['KeyF'] }],
		frame: 80
	}
} satisfies Record<string, Scenario>;
