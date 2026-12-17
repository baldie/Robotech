import { type Scenario } from './common.ts';

export const order = 120;

export default {
	spawn: {
		about: 'Free flight at the spawn pose, as the visual check: the cheapest smoke test',
		query: 'intro=0',
		frame: 20,
		hud: true
	}
} satisfies Record<string, Scenario>;
