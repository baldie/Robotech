import { EARTH, type Scenario } from './common.ts';

export const order = 1730;

/**
 * A Royal Command Battloid, the pink one, the green or the black (#4359), up the main street with a few Scouts under it (#3432,
 * standard since #3745), from the player's own eye: `?shotroyal=` is how
 * far off, and whether they have just fired (`:roused`) or it is the green one (`:green`) or the black (`:black`). An enemy design: look at these yourself, and
 * never `--upload` them.
 */
const royal = (about: string, stage: string, frame: number, device?: 'phone'): Scenario => ({
	about,
	query: `${EARTH}&saddlegun=off&shotroyal=${stage}`,
	frame,
	frameMs: 48,
	...(device ? { device } : {})
});

export default {
	'earth-royal-stare': royal(
		'It hangs there looking at the player, its gun half up (#3432)',
		'30',
		62
	),
	'earth-royal-point': royal('...pointing, the Scouts turned and coming (#3432)', '30', 36),
	'earth-royal-pods': royal('Roused: its pods open (#3432)', '30:roused', 39),
	'earth-royal-swarm': royal('...and its missiles on their way (#3432)', '30:roused', 58),
	'earth-royal-green': royal('The green one, its pods open at once (#3432)', '30:green', 42),
	'earth-royal-black': royal('The black one, its pods open at once (#4359)', '30:black', 42),
	'earth-royal-stare-phone': royal('The stare, on a phone (#3432)', '30', 62, 'phone')
} satisfies Record<string, Scenario>;
