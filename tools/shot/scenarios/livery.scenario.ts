import { SHOT_CITY, type Scenario } from './common.ts';

/**
 * The pilot's helmet stripe in each livery colour (#1578, Options > Experimental >
 * Livery colour): out of the Veritech on the hangar's lift, close on the helmet.
 */
const liveryScenarios = (): Record<string, Scenario> =>
	Object.fromEntries(
		['red', 'blue', 'green', 'yellow', 'purple'].map((colour) => [
			`livery-${colour}`,
			{
				about: `The pilot's helmet stripe in ${colour} (#1578, \`?livery=\`), close, out of the Veritech on the hangar's lift`,
				query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=1&death=off&livery=${colour}`,
				steps: [{ frame: 30, press: ['KeyF'] }],
				frame: 60,
				camera: 'pilot,2.2,~200,-8'
			}
		])
	);

export const order = 60;

export default liveryScenarios();
