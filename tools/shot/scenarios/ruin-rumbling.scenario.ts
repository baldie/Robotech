import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 600;

export default {
	'ruin-rumbling': {
		about: 'The same building finished off: rumbling, shedding dust (#581)',
		query: `${SHOT_CITY}&at=towers&shotruin=near:rumbling`,
		frame: 24,
		camera: 'building:near,60,~0,-10'
	}
} satisfies Record<string, Scenario>;
