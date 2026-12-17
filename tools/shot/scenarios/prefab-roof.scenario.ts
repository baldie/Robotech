import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 760;

export default {
	'prefab-roof': {
		about:
			"The pilot on foot on a prefab's roof (#1380): a sealed building with no floors, where the office view once crashed the game",
		query: `${SHOT_CITY}&at=chase&shotpilot=sealed:roof`,
		frame: 24,
		camera: 'pilot,6,~180,-20'
	}
} satisfies Record<string, Scenario>;
