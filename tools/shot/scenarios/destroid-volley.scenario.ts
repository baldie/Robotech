import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 260;

export default {
	'destroid-volley': {
		about:
			'The beacon planted, three pods on the street marked, the Destroid at its post as its volley leaves the barrels (#927, #1282): stepRun marks the foes and fires on them',
		// `death=off`: the pods see the pilot on the roof, and one hit kills on foot; MIA would freeze the moment.
		query: `${SHOT_CITY}&at=chase&beaconpose=strike&beaconfire=1400&shotfoes=3&death=off`,
		// 48 ms frames: the volley leaves 1.4 s in, about frame 29; its rounds 240 ms apart.
		frameMs: 48,
		frame: 44,
		// Behind it and over its shoulder, down its line of fire to the marked pods.
		camera: 'destroid,40,~-25,-14'
	}
} satisfies Record<string, Scenario>;
