import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 450;

export default {
	'store-pad': {
		about:
			"The depot's store on a gamepad (#1687): store-depot's moment, the d-pad's arrows on the items and Back on Ready",
		query: `${SHOT_CITY}&at=chase&economy=on&repairpose=rack&shotstore=32:9&death=off&glyphs=pad`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
