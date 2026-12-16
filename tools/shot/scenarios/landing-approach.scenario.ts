import { SHOT_CITY, GEAR_THROTTLE, type Scenario } from './common.ts';

export const order = 170;

export default {
	// The fighter lands on its gear (#1513): `?at=landing` puts it low and slow down a
	// boulevard lane, the gear down; the throttle held down to idle-ish, it sinks onto
	// the street, rolls out to a taxi, and the stick turns it on the wide taxi radius.
	'landing-approach': {
		about: 'The fighter on approach down a boulevard lane, low and slow, its gear down (#1513)',
		query: `${SHOT_CITY}&at=landing`,
		frame: 100,
		steps: GEAR_THROTTLE,
		camera: 'craft,26,~150,8'
	}
} satisfies Record<string, Scenario>;
