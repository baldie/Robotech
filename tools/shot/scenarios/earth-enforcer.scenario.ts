import { EARTH, type Scenario } from './common.ts';

export const order = 1730;

/**
 * An Invid Enforcer in the Earth town (#3426, Options > Experimental > Bigger Invid), from
 * the player's own eye: `?shotenforcer=<m>` is how far down the main street it stands,
 * `,house` puts them behind a house it saw them go behind, `,back` right behind it.
 */
const enforcer = (
	about: string,
	stage: string,
	frame: number,
	more: Partial<Scenario> = {}
): Scenario => ({
	about,
	query: `${EARTH}&bigger=waves&saddlegun=off&shotenforcer=${stage}`,
	frame,
	...more
});

export default {
	'earth-enforcer-roofs': enforcer('Over the rooftops, from a yard (#3426)', '40,house', 40),
	'earth-enforcer-street': enforcer('Down the street (#3426)', '45', 40),
	'earth-enforcer-lights': enforcer('...two of its three lights on (#3426)', '45', 75),
	'earth-enforcer-beam': enforcer('...its beam down the street (#3426)', '45', 150),
	'earth-enforcer-house': enforcer(
		'Its beam through the house they are behind (#3426)',
		'40,house',
		150
	),
	'earth-enforcer-side': enforcer(
		'...from beside them, the Enforcer itself out of the picture (#3426)',
		'40,house',
		150,
		{ camera: 'pilot,12,~62,-10' }
	),
	'earth-enforcer-back': enforcer('Its back, from the ground behind it (#3426)', '24,back', 40),
	'earth-enforcer-phone': enforcer('...its beam, on a phone (#3426)', '45', 150, {
		device: 'phone'
	})
} satisfies Record<string, Scenario>;
