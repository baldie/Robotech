import { GEAR_THROTTLE, type Scenario } from './common.ts';

export const order = 185;

export default {
	// The fighter sets down on the Prometheus's deck (#2266): `?at=deck` puts it low
	// and slow over the deck in space, the gear down; the throttle shut, it sinks
	// onto the deck and rolls out, as on the boulevard (#1513).
	'landing-deck': {
		about: 'The fighter on its wheels on the Prometheus deck after a throttle-shut approach (#2266)',
		query: 'intro=0&at=deck',
		frame: 240,
		steps: GEAR_THROTTLE,
		camera: 'craft,32,~200,-22'
	}
} satisfies Record<string, Scenario>;
