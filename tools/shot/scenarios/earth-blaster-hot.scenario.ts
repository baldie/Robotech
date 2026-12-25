import { EARTH, type Scenario } from './common.ts';

export const order = 1531;

export default {
	'earth-blaster-hot': {
		about: 'The same, fired until it overheats (#2896): the ring red, the glass gone',
		query: `${EARTH}&shotpilot=50.3:0:6.6:0`,
		steps: [4, 10, 16, 22, 28, 34].map((frame) => ({ frame, press: ['KeyZ'] })),
		frame: 37,
		frameMs: 48,
		hud: true
	}
} satisfies Record<string, Scenario>;
