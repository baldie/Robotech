import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 820;

export default {
	'walkin-bank-back': {
		about:
			"The walk-in bank's back door (#1706): one of the model's own doorways opened, so it is no dead end, the pilot's eyes 3 m out",
		query: `${SHOT_CITY}&at=chase&shotpilot=walkin:bank:back`,
		frame: 24,
		camera: 'pilot,0,~0,-5'
	}
} satisfies Record<string, Scenario>;
