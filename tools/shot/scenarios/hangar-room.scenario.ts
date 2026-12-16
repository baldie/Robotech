import { type Scenario } from './common.ts';

export const order = 400;

export default {
	'hangar-room': {
		about:
			"The U.N. Spacy hangar depot's bunker room by the repair kit, on foot (#1516): its walls, ceiling and floor drawn, not space and the street's underside",
		query: `biome=city&cityseed=9&intro=0&at=chase&unhangar=on&death=off&shotpilot=-965:-4.5:-579:180`,
		frame: 30,
		hud: true
	}
} satisfies Record<string, Scenario>;
