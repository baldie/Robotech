import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 442;

/**
 * The damage upgrade's rounds (#1822): the fighter's gun pod held on in the
 * countdown, at each level 0 to 3, from beside the craft so the tracers'
 * colour reads: amber, gold, green, electric blue.
 */
export default Object.fromEntries(
	[0, 1, 2, 3].map((k) => [
		`damage-rounds-${k}`,
		{
			about: `The damage upgrade's rounds at level ${k} (#1822, Experimental > Endless economy): the fighter firing in the countdown, its tracers in level ${k}'s colour`,
			query: `${SHOT_CITY}&at=chase&economy=on&death=off&shotstore=40:0:00${k}0`,
			frame: 30,
			steps: [{ frame: 10, down: ['KeyQ'] }],
			camera: 'craft,45,~60,-4'
		}
	])
) satisfies Record<string, Scenario>;
