import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 110;

export default {
	'phone-radar': {
		about:
			'On foot on a phone (#1477): a finger down on the radar itself holds it enlarged; the right half stays the camera',
		query: `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250`,
		device: 'phone',
		frameMs: 48,
		steps: [{ frame: 28, touch: { at: '#radar' } }],
		frame: 40,
		hud: true
	}
} satisfies Record<string, Scenario>;
