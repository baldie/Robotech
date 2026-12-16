import { SHOT_CITY, LIFT, type Scenario } from './common.ts';

export const order = 440;

export default {
	'store-phone-landscape': {
		about:
			"The depot's store on a phone held sideways (#1768): store-phone's moment at 863×360, the list clear of the rack's Take and the thumb column",
		query: `${SHOT_CITY}&at=chase&economy=on&repairpose=rack&shotstore=32:9&death=off`,
		frame: 30,
		hud: true,
		device: 'phone-landscape',
		steps: LIFT
	}
} satisfies Record<string, Scenario>;
