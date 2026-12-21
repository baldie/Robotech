import type { Scenario } from './common.ts';

export const order = 900;

/** Two scripted seats round the player that have said a few lines (#2239, `?mpchatdemo=`, debug). */
const TALK = 'intro=0&mpghosts=2';

export default {
	'chat-bubble': {
		about:
			"Multiplayer chat (#2239): a scripted seat's line as a bubble over its name tag, and the log of the last lines bottom left over the instruments",
		query: `${TALK}&mpchatdemo=1`,
		frame: 40,
		hud: true
	},
	'chat-field': {
		about:
			'Multiplayer chat (#2239): the one-line field open under the log, Enter to send, Esc to close',
		query: `${TALK}&mpchatdemo=open`,
		frame: 40,
		hud: true
	}
} satisfies Record<string, Scenario>;
