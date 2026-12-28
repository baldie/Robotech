import { EARTH, type Scenario } from './common.ts';

export const order = 1717;

export default {
	'earth-flower-tended-phone': {
		about:
			'An Invid Scout on its rounds, bent over the Flower of Life out in the ruins (#3228), on a phone',
		query: `${EARTH}&shotpilot=0:0:-400:0`,
		camera: '244:1.2:-141.8,8,45,-10',
		frame: 575,
		frameMs: 100,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
