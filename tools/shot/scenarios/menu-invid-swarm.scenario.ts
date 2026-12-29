import { type Scenario } from './common.ts';

export const order = 1732;

/** The switch: stepped once, it is on A and waits for the reload. */
const ROW = '#experiment-swarm';

export default {
	'menu-invid-swarm': {
		about:
			"The menu's Invid swarm (#3511, Experimental), stepped from Current to A · Independent, with 'Reload to apply' showing",
		query: 'intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: ROW },
			// A click on the line under it only brings the whole of it into view.
			{ frame: 16, click: `${ROW}-about` }
		],
		frame: 20,
		hud: true
	}
} satisfies Record<string, Scenario>;
