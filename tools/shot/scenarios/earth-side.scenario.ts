import { EARTH, type Scenario } from './common.ts';

export const order = 1515;

export default {
	'earth-side': {
		about: 'Down a side street of the Earth town, as someone walking it sees it (#2893)',
		query: EARTH,
		frame: 30,
		camera: '9:1.7:-60,0,0,-6'
	},
	'earth-car': {
		about: 'A car left for years on a side street of the Earth town (#2893)',
		query: EARTH,
		frame: 30,
		camera: '82:2.2:-81,0,116,-14'
	}
} satisfies Record<string, Scenario>;
