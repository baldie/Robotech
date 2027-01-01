import { EARTH, type Scenario } from './common.ts';

export const order = 1731;

/**
 * The blast an Invid goes down in (#4295), at one open spot down the main street, from one
 * eye on one frame, so two kinds or two builds can be laid side by side. The fireball hides
 * the body on this frame, and the Scout pair's hurt one stands behind it: no Invid shows.
 */
const blast = (about: string, stage: string): Scenario => ({
	about,
	query: `${EARTH}&saddlegun=off&${stage}`,
	camera: '-180:3:0,45,-90,-4',
	frame: 30
});

export default {
	'earth-blast-enforcer': blast(
		"An Enforcer's defeat blast down the street (#4295)",
		'shotenforcer=180,down'
	),
	'earth-blast-scout': blast(
		"...and a Scout's, at the same spot (#4295)",
		'shotbleed=-189:0:0&shotpilot=0:0:0:-90'
	)
} satisfies Record<string, Scenario>;
