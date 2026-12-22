import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 447;

/**
 * A Guardian walks forward across a crowded corner, the trigger (Q) held (#2425,
 * core/city/street): what it runs into and what its rounds land on go down on
 * the tick. `--frames 4 --every 20` is the strip.
 */
export default {
	'guardian-street': {
		about:
			'A Guardian walking and firing through a crowded corner (#2425): the parked cars it ran through behind it, wrecked and smoking',
		query: `${SHOT_CITY}&at=carside&death=off`,
		steps: [{ frame: 4, down: ['KeyW', 'KeyQ'] }],
		frameMs: 48,
		frame: 40,
		// From ahead and to its side, back over what it ran through.
		camera: 'craft,30,~235,-30'
	}
} satisfies Record<string, Scenario>;
