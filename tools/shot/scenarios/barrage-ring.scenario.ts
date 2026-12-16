import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 270;

export default {
	'barrage-ring': {
		about:
			"The barrage's warning (#1618, `?barragewarn=alarm`): the beacon planted, the Destroid on its way, a red ring round its strike zone seen from high over the beacon's roof",
		query: `${SHOT_CITY}&at=chase&beaconpose=walk&barragewarn=alarm&death=off`,
		frameMs: 48,
		frame: 30,
		camera: 'beacon,520,~200,-38'
	}
} satisfies Record<string, Scenario>;
