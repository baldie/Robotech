import { EARTH, type Scenario } from './common.ts';

export const order = 1584;

/** Transform as it starts, then one salvo into the six Invid bunched down the street (#3417). */
const salvo = (about: string, frame: number): Scenario => ({
	about,
	query: `${EARTH}&saddlegun=off&shotbunch=6`,
	steps: [
		{ frame: 2, down: ['KeyX'] },
		{ frame: 4, up: ['KeyX'] },
		{ frame: 70, down: ['KeyZ'] },
		{ frame: 73, up: ['KeyZ'] }
	],
	frame,
	hud: true
});

export default {
	'cyclone-salvo': salvo('One salvo from the armour on its way into a bunch of Invid (#3417)', 112),
	'cyclone-salvo-after': salvo('...and what is left of the bunch a moment later (#3417)', 146)
} satisfies Record<string, Scenario>;
