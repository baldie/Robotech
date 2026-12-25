import { EARTH, type Scenario } from './common.ts';

export const order = 1534;

export default {
	'earth-blaster-phone': {
		about: 'The hand blaster on a phone (#2896): its Fire button in the thumb column',
		query: `${EARTH}&shotpilot=50.3:0:6.6:0`,
		steps: [{ frame: 8, tap: '#fire' }],
		frame: 11,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
