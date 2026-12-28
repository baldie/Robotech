import { EARTH, type Scenario } from './common.ts';

export const order = 1728;

/** An Invid Soldier in the main street with a few Scouts round it (#3424, Options > Experimental > Bigger Invid), from the player's own eye: `?shotsoldier=` is how far off. */
const soldier = (about: string, off: number, frame: number): Scenario => ({
	about,
	query: `${EARTH}&bigger=waves&saddlegun=off&shotsoldier=${off}`,
	frame
});

export default {
	'earth-soldier-point': soldier(
		'A Soldier 20 m off, its arm up to send the Scouts (#3424)',
		20,
		60
	),
	'earth-soldier-point-far': soldier('...the same from 60 m (#3424)', 60, 60),
	'earth-soldier-go': soldier('...and its arm down: they come from two sides (#3424)', 60, 190)
} satisfies Record<string, Scenario>;
