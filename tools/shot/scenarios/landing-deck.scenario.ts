import { GEAR_THROTTLE, type Scenario } from './common.ts';

export const order = 185;

export default {
	// The fighter sets down on the Prometheus's deck (#2266): `?at=deck` puts it low
	// and slow over the deck in space, the gear down; the throttle shut, it sinks
	// onto the deck and rolls out, as on the boulevard (#1513).
	'landing-deck': {
		about:
			'The fighter stopped on its wheels on the Prometheus deck after a throttle-shut approach (#2266)',
		query: 'intro=0&at=deck',
		frame: 480,
		steps: GEAR_THROTTLE,
		// A fixed eye off the deck's outer side, looking across it: the roll-out stays in frame.
		camera: '-1120:-585:850,260,180,-20'
	}
} satisfies Record<string, Scenario>;
