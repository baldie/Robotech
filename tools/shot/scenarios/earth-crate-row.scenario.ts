import { EARTH, type Scenario } from './common.ts';

export const order = 1534;

export default {
	'earth-crate-row': {
		about: 'A row of crates across the Earth town’s main street, one shot into its middle (#4291)',
		query: `${EARTH}&scout=off&shotpilot=150.5:0:0.7:90`,
		steps: [
			{ frame: 6, mouse: { x: 0.5, y: 0.5 } },
			{ frame: 8, mouse: { x: 0.5, y: 0.62 } },
			{ frame: 14, press: ['KeyZ'] }
		],
		frame: 26,
		frameMs: 48,
		hud: true
	},
	'earth-crate-stack': {
		about: 'The same row, one shot into the crate piled on another: that one alone goes (#4291)',
		query: `${EARTH}&scout=off&shotpilot=150.5:0:-0.4:90`,
		steps: [
			{ frame: 6, mouse: { x: 0.5, y: 0.5 } },
			{ frame: 8, mouse: { x: 0.5, y: 0.55 } },
			{ frame: 14, press: ['KeyZ'] }
		],
		frame: 26,
		frameMs: 48,
		hud: true
	}
} satisfies Record<string, Scenario>;
