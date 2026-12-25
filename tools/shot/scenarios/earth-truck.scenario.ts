import { EARTH, type Scenario } from './common.ts';

export const order = 1606;

export default {
	'earth-truck': {
		about:
			'A truck down the main street from where a run starts (#2903), shut, beside its blue pole and light',
		query: `${EARTH}&scout=off`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
