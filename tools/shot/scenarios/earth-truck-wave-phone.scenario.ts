import { EARTH, type Scenario } from './common.ts';

export const order = 1611.2;

export default {
	'earth-truck-wave-phone': {
		about:
			"The shut truck's hint (#4165) on an upright phone: one line, clear of the buttons and the radar",
		query: `${EARTH}&at=chase&wave=2&shottruck=0`,
		frame: 30,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
