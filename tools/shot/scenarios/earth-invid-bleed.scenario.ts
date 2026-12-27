import { EARTH, type Scenario } from './common.ts';

export const order = 1724;

/**
 * What the Invid bleed (#3236, Options > Experimental > Invid bleed green), on the ground
 * and with no Invid in the picture: the dead one has sunk away and the hurt one gone on.
 */
const bled = (about: string, at: string, camera: string, frame = 110): Scenario => ({
	about,
	query: `${EARTH}&invidbleed=on&shotbleed=${at}&shotpilot=180:0:100:0`,
	camera,
	frame,
	frameMs: 100
});

export default {
	'earth-invid-bleed': bled(
		'The trail an Invid left as it limped off (#3236), back along it to its splash',
		'-60:0:90',
		'-50:0:-3,20,275,-22',
		130
	),
	'earth-invid-bleed-pool': bled(
		'Where one Invid was hit and another killed (#3236): a splash on the road, a pool on the grass',
		'-60:0:90',
		'-60:0:-4,11,215,-38'
	),
	'earth-invid-bleed-corner': bled(
		'The trail an Invid left across the grass and round a corner (#3236)',
		'100:40:0',
		'93:0:34,14,50,-24',
		120
	)
} satisfies Record<string, Scenario>;
