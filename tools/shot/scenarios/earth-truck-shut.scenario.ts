import { EARTH, type Scenario } from './common.ts';

export const order = 1608;

export default {
	'earth-truck-shut': {
		about: 'A truck (#2903) from behind, shut: nobody has pulled up',
		query: `${EARTH}&scout=off&shotpilot=-147:0:-8.5:105`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
