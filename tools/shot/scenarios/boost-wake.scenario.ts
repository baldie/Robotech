import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1502;

/**
 * The boost wake (#2403, standard since #2476): a fighter low down a street
 * with boost held, touching nothing (`at=cars`), the windows beside it blowing
 * out behind it. Shot from across the street at the facade it has
 * just passed; `boostwake=off` leaves every pane whole.
 */
export default {
	'boost-wake': {
		about:
			'Boost wake (#2403): a low full-boost pass down a street, the windows it passed blown out a beat behind the fighter',
		query: `${SHOT_CITY}&at=cars&death=off`,
		steps: [{ frame: 2, down: ['ArrowUp', 'ShiftLeft'] }],
		frameMs: 33,
		frame: 38,
		camera: '800:6:-396,24,345,4'
	}
} satisfies Record<string, Scenario>;
