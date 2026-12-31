import { EARTH, type Scenario } from './common.ts';

export const order = 1591;

/** In armour, stood still before a bunch of Invid; the missiles pressed on frame 120 (#4088). */
const salvo = (
	about: string,
	frame: number,
	{
		bunch = '6',
		camera,
		more = '',
		keys = []
	}: {
		bunch?: string;
		camera?: string;
		more?: string;
		/** Held from a little before the press. */
		keys?: string[];
	} = {}
): Scenario => ({
	about: `${about} (#4088)`,
	query: `${EARTH}&saddlegun=off&shotbunch=${bunch}${more}`,
	steps: [
		{ frame: 36, down: ['KeyX'] },
		{ frame: 39, up: ['KeyX'] },
		...(keys.length ? [{ frame: 104, down: keys }] : []),
		{ frame: 120, down: ['KeyZ'] },
		{ frame: 123, up: ['KeyZ'] }
	],
	frame,
	hud: false,
	...(camera ? { camera } : {})
});
const BEHIND = 'pilot,4.2,~0,-12';

export default {
	'armour-salvo-opens': salvo('Braced, its panels open, nothing sent yet', 126, { camera: BEHIND }),
	'armour-salvo-rocks': salvo('Rocked back as its missiles leave', 138, { camera: BEHIND }),
	'armour-salvo-shut': salvo('Upright again, its panels shut', 180, { camera: BEHIND }),
	'armour-salvo-circus': salvo('Four missiles curling past one another', 154),
	'armour-salvo-one': salvo('Four missiles after one Invid', 154, { bunch: '1' }),
	'armour-salvo-eight': salvo('Eight missiles into a crowd', 162, { bunch: '8:3' }),
	'armour-salvo-runs': salvo('Braced from the waist up on the run', 134, {
		camera: BEHIND,
		keys: ['KeyW']
	}),
	'armour-salvo-off': salvo('Eight missiles with the salvo’s look off', 162, {
		bunch: '8:3',
		more: '&armoursalvo=off'
	})
} satisfies Record<string, Scenario>;
