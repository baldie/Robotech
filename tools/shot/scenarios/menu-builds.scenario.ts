import { type Scenario } from './common.ts';

export const order = 131;

export default {
	'menu-builds': {
		about:
			"The menu's builds panel open (#936): the last five builds that changed the game, pipeline-only merges left out (#2012)",
		query: 'intro=0',
		steps: [
			{ frame: 10, press: ['Escape'] },
			{ frame: 14, click: '#build' }
		],
		frame: 20,
		hud: true
	}
} satisfies Record<string, Scenario>;
