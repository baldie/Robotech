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
	}
} satisfies Record<string, Scenario>;
