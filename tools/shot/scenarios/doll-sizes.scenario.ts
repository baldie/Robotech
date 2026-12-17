import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 443;

export default {
	'doll-roof': {
		about:
			"A rooftop doll (#1822, Experimental > Endless economy): worth 4, half again as tall, in the apron before building 259's headhouse door in city 5, from the pilot's eyes 3 m off. doll-indoor is a worth-2 one from as far",
		query: `${SHOT_CITY}&at=chase&economy=on&death=off&shotpilot=-151.7:28:-623.4:0`,
		frame: 30,
		camera: 'pilot,0,~180,-25'
	},
	'doll-indoor': {
		about:
			"An indoor doll (#1822, Experimental > Endless economy): worth 2, today's size, on building 490's ground floor in city 5, from the pilot's eyes 3 m off: doll-roof's twin",
		query: `${SHOT_CITY}&at=chase&economy=on&death=off&shotpilot=498.2:0.3:306.9:0`,
		frame: 30,
		camera: 'pilot,0,~90,-25'
	},
	'doll-roof-glint': {
		about:
			"Rooftop dolls glint (#1822): from the fighter's chase over city 5 at the start of a run with the Endless economy, the six rooftop dolls out shown by their round aqua glints",
		query: `${SHOT_CITY}&at=chase&economy=on&death=off`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
