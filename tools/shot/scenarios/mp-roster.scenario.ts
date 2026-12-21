import type { Scenario } from './common.ts';

export const order = 902;

/** Two scripted seats round the player, with the demo's chat and roster (#2241, `?mpchatdemo=`, debug). */
const TALK = 'intro=0&mpghosts=2&mpchatdemo=1';

export default {
	'mp-roster': {
		about:
			'The pause menu in a multiplayer world (#2241): Players, a row each with the colour dot and name, Mute on each other player, you with no button',
		query: TALK,
		steps: [{ frame: 10, press: ['Escape'] }],
		frame: 30,
		hud: true
	},
	'mp-tags-near': {
		about:
			"Name tags near (#2241): the scripted seats inside 150 m, each tag its full size, white with the seat's colour dot",
		query: TALK,
		frame: 40,
		hud: true
	},
	'mp-tags-far': {
		about:
			'Name tags far (#2241): the eye pulled 450 m back, the tags faded and shrunk toward the pip they become by 600 m',
		query: TALK,
		camera: 'craft,450,~180,15',
		frame: 40,
		hud: true
	}
} satisfies Record<string, Scenario>;
