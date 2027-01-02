import { EARTH, SHOT_CITY, type Scenario } from './common.ts';

export const order = 1592;

/** In armour before a bunch of Invid, the missiles pressed on frame 120, seen from up the street looking back: no Invid in the picture (#4532). */
const armour = (about: string, frame: number, camera: string, bunch = '6'): Scenario => ({
	about: `${about} (#4532)`,
	query: `${EARTH}&saddlegun=off&shotbunch=${bunch}`,
	steps: [
		{ frame: 36, down: ['KeyX'] },
		{ frame: 39, up: ['KeyX'] },
		{ frame: 120, down: ['KeyZ'] },
		{ frame: 123, up: ['KeyZ'] }
	],
	frame,
	camera
});

export default {
	'missile-circus-armour': armour(
		'The armour’s four missiles fanned out over the street',
		152,
		'pilot,16,~150,-14'
	),
	'missile-circus-armour-eight': armour('Eight of them', 158, 'pilot,16,~150,-14', '8:3'),
	'missile-circus-caps': armour(
		'Their red nose caps, loaded in its open panels',
		126,
		'pilot,2.6,~160,-34'
	),
	'missile-circus-fighter': {
		about: 'The fighter’s twelve, let go down the street with nothing locked (#4532)',
		query: `${SHOT_CITY}&at=chase&waves=off`,
		steps: [
			{ frame: 20, down: ['KeyZ'] },
			{ frame: 23, up: ['KeyZ'] }
		],
		frame: 62
	}
} satisfies Record<string, Scenario>;
