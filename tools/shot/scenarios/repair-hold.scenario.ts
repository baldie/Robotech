import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 385;

export default {
	'repair-hold': {
		about:
			"On foot beside the damaged Veritech with a repair kit, F held about 2 s (#1764): the Repair chip's ring part-filled, the shared hold's",
		query: `${SHOT_CITY}&at=chase&repairpose=1`,
		steps: [{ frame: 30, down: ['KeyF'] }],
		frame: 30 + Math.round(2350 / 48),
		frameMs: 48,
		hud: true
	}
} satisfies Record<string, Scenario>;
