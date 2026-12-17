import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 230;

export default {
	'window-landing-reseat': {
		about:
			'Coming down toward the window wall (#1511): the fighter at 40 m flies down the boulevard and turns Guardian short of the glass, dropping to the esplanade, the eye riding it and looking out through the glass; with option A of card #1532 as shipped (re-seating), the twin of window-landing',
		query: `${SHOT_CITY}&at=window`,
		frame: 200,
		steps: [{ frame: 60, press: ['KeyX'] }],
		// The craft's own eyes, looking down +x at the glass, a little up.
		camera: 'craft,0,90,10'
	}
} satisfies Record<string, Scenario>;
