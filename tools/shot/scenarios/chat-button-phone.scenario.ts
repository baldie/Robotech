import { LIFT, SHOT_CITY, type Scenario } from './common.ts';

export const order = 902;

/** On foot, where the radar shows, in a world with two scripted players talking. */
const query = `${SHOT_CITY}&at=chase&death=off&shotpilot=-719.4:0:64.3:250&mpghosts=2&mpchatdemo=1`;
const foot = { query, frameMs: 48, frame: 26, hud: true, steps: LIFT };
const open = { ...foot, steps: [...LIFT, { frame: 15, click: '.mp-chat-open' }] };

export default {
	'chat-button-phone': {
		about: 'On foot in a world on a phone (#3364): the Chat plate under Menu, the radar clear',
		device: 'phone',
		...foot
	},
	'chat-button-phone-landscape': {
		about: 'chat-button-phone held sideways: the Chat plate in the Menu row',
		device: 'phone-landscape',
		...foot
	},
	'chat-button-open-phone': {
		about: 'chat-button-phone with the field open: the log and phrases under the radar',
		device: 'phone',
		...open
	},
	'chat-button-open-phone-landscape': {
		about: 'chat-button-phone held sideways, the field open: the log and phrases beside the radar',
		device: 'phone-landscape',
		...open
	}
} satisfies Record<string, Scenario>;
