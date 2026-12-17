import { SHOT_CITY, LIFT, type Scenario } from './common.ts';

export const order = 430;

export default {
	'store-phone': {
		about:
			"The depot's store on a phone (#1723): store-depot's moment with a finger landed and lifted, so the HUD draws for touch; the list over the rack's Take",
		query: `${SHOT_CITY}&at=chase&economy=on&repairpose=rack&shotstore=32:9&death=off`,
		frame: 30,
		hud: true,
		device: 'phone',
		steps: LIFT
	}
} satisfies Record<string, Scenario>;
