import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 280;

export default {
	'barrage-street': {
		about:
			"The barrage's red ring from the street (#1618): the pilot on foot by the Destroid's post, the ring's band of red light across the street",
		query: `${SHOT_CITY}&at=chase&beaconpose=street&barragewarn=alarm&death=off`,
		frameMs: 48,
		frame: 30,
		camera: 'pilot,9,~180,-8'
	}
} satisfies Record<string, Scenario>;
