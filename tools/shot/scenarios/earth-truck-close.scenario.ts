import { EARTH, type Scenario } from './common.ts';
import open from './earth-truck-open.scenario.ts';

export const order = 1609;

/** Lunk's truck (#3151), the one down the first street: shut, seen from `camera`. */
const shut = (camera: string, about: string, more: Partial<Scenario> = {}): Scenario => ({
	about,
	query: `${EARTH}&scout=off`,
	frame: 8,
	camera,
	...more
});
/** ...and with the Cyclone at its back, its tailgate down. */
const down = (camera: string, about: string): Scenario => ({
	...open['earth-truck-open'],
	frame: 68,
	about,
	camera,
	hud: false
});

export default {
	'truck-shut': shut('-134.2:0.8:-11.4,5.5,60,-20', "Lunk's truck (#3151), shut, from behind"),
	'truck-front': shut('-133.6:0.7:-11.4,6,-140,-18', "Lunk's truck (#3151) from its front corner"),
	'truck-side': shut('-133.8:0.8:-11.4,6,180,-3', "Lunk's truck (#3151) from its side"),
	'truck-street': shut(
		'-133.8:3.5:-11,30,106,-3',
		"Lunk's truck (#3151) from down the street, under its blue light"
	),
	'truck-open': down('-135.6:0.9:-11.4,3.4,50,-24', "Lunk's truck (#3151), its tailgate down"),
	'truck-open-side': down(
		'-135.8:0.7:-11.4,2.6,180,-4',
		"Lunk's truck (#3151), its tailgate down, from the side: clear of the exhausts"
	),
	'truck-open-phone': {
		...down('-135.6:0.9:-11.4,4.5,62,-20', "Lunk's truck (#3151) on a phone, its tailgate down"),
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
