import { LIFT, type Scenario } from './common.ts';

export const order = 901;

export default {
	'chat-bubble-phone': {
		about:
			"Multiplayer chat on a phone (#2239): a finger landed and lifted so the touch layout draws, the chat button on the top edge, a scripted seat's bubble and the log",
		query: 'intro=0&mpghosts=2&mpchatdemo=1',
		frame: 40,
		hud: true,
		device: 'phone',
		steps: LIFT
	},
	'chat-phrases-phone': {
		about:
			'Quick phrases on a phone (#2240): the chat field open with the row of six phrases over it, wrapping, and the dots over a scripted seat that is typing',
		query: 'intro=0&mpghosts=2&mpchatdemo=open',
		frame: 40,
		hud: true,
		device: 'phone',
		// The finger that brings the touch layout up closes the field: the chat button opens it again.
		steps: [...LIFT, { frame: 16, click: '.mp-chat-open' }]
	}
} satisfies Record<string, Scenario>;
