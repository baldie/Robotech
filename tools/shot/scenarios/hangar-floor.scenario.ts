import { SHOT_CITY, type Scenario } from './common.ts';

/**
 * The U.N. Spacy hangar's floor (#1647, #1726): from the pilot's eyes on foot in
 * the hall, and from the lift riding down the shaft, looking down into the hall.
 */
const hangarFloorScenarios = (): Record<string, Scenario> => ({
	'hangar-floor': {
		about:
			"The hangar's floor (#1647) from the pilot's eyes, on foot on the walkway facing a Destroid's bay",
		// On the walkway in front of the middle Destroid's bay in seed 5's hangar, facing it.
		query: `${SHOT_CITY}&at=chase&unhangar=on&death=off&shotpilot=-962:-32:-151:180`,
		frame: 30,
		camera: 'pilot,0,~0,-16'
	},
	'hangar-floor-shaft': {
		about: "The hangar's floor (#1647) from the lift on the way down, looking down into the hall",
		query: `${SHOT_CITY}&at=chase&unhangar=on&shotlift=0.8&death=off`,
		frame: 20,
		camera: 'craft,0,~0,-45,3'
	}
});

export const order = 70;

export default hangarFloorScenarios();
