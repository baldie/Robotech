import { EARTH, type Scenario } from './common.ts';

export const order = 1589;

/** Transform, pressed once: 0.75 s, 45 frames, from frame 6. */
const FOLD: NonNullable<Scenario['steps']> = [
	{ frame: 6, down: ['KeyX'] },
	{ frame: 9, up: ['KeyX'] }
];
/** The Cyclone's change (#3428), as `what` locks on, `at` of the way through it. */
const swap = (what: string, at: number): Scenario => ({
	about: `The Cyclone's change: ${what}, ${Math.round(at * 100)}% of the way (#3428)`,
	query: `${EARTH}&scout=off&shotdrive=whole`,
	steps: FOLD,
	frame: 11 + Math.ceil(at * 45),
	camera: 'pilot,4.6,-40,-7'
});
const armour = (
	about: string,
	keys: string[],
	frame: number,
	camera: string,
	query = ''
): Scenario => ({
	about: `${about} (#3428)`,
	query: `${EARTH}&scout=off&shotdrive=whole${query}`,
	steps: [...FOLD, ...(keys.length ? [{ frame: 70, down: keys }] : [])],
	frame,
	camera
});

export default {
	'cyclone-swap-1-boot-right': swap('the right boot locks on', 0.12),
	'cyclone-swap-2-boot-left': swap('the left boot locks on', 0.22),
	'cyclone-swap-3-thighs': swap('the thighs lock on', 0.32),
	'cyclone-swap-4-hips': swap('the hips lock on', 0.42),
	'cyclone-swap-5-chest': swap('the chest locks on', 0.52),
	'cyclone-swap-6-arm-right': swap('the right arm locks on', 0.62),
	'cyclone-swap-7-arm-left': swap('the left arm locks on', 0.72),
	'cyclone-swap-8-pack': swap('the wheels and engines lock on', 0.83),
	'cyclone-swap-9-helmet': swap('the helmet locks on', 0.93),
	'cyclone-swap-stands': armour('The new armour, stood', [], 70, 'pilot,4.6,-40,-7'),
	'cyclone-swap-back': armour('The new armour from behind', [], 70, 'pilot,4.6,195,-9'),
	'cyclone-swap-gun': armour(
		'The new armour firing the gun on its left arm',
		['KeyQ'],
		84,
		'pilot,4.6,-40,-7'
	),
	'cyclone-swap-missiles': armour(
		'The new armour’s salvo leaving the engines beside its wheels',
		['KeyZ'],
		76,
		'pilot,4.6,195,-9'
	),
	'cyclone-swap-old': armour(
		'The form it had before, with ?armour=old',
		[],
		70,
		'pilot,4.6,-40,-7',
		'&armour=old'
	)
} satisfies Record<string, Scenario>;
