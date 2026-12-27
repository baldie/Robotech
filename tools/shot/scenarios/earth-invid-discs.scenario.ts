import { EARTH, type Scenario } from './common.ts';

export const order = 1726;

/**
 * What an armed Invid fires (#3296), held at moments of the Shock Trooper's firing move in
 * "Model preview": framed on the balls and the discs. It stands near -170 facing down -x, its
 * barrels 4 m up, and fires at the start, 16 m ahead.
 */
const fired = (
	about: string,
	k: number,
	camera: string,
	rest: Partial<Scenario> = {}
): Scenario => ({
	about,
	query: `${EARTH}&preview=shocktrooper&previewat=fire,${k}`,
	frame: 20,
	camera,
	...rest
});

export default {
	'earth-invid-disc-ball': fired(
		'The ball at each barrel, just begun (#3296)',
		0.27,
		'-171.5:4:0,4.5,70,6'
	),
	'earth-invid-disc-ball-full': fired(
		'The ball at each barrel, whole, as the first pair is about to go (#3296)',
		0.515,
		'-171.5:4:0,4.5,70,6'
	),
	'earth-invid-discs-side': fired(
		'Every pair in the air, from the side (#3296)',
		0.685,
		'-178:3:0,13,0,2'
	),
	'earth-invid-discs-front': fired(
		'The discs coming, from low in front of them (#3296)',
		0.685,
		'-176:3:0,11,84,9'
	),
	'earth-invid-discs-corner': fired(
		'The discs going by, from behind and to one side (#3296)',
		0.685,
		'-176:3:0,12,222,6'
	),
	// The burst passes through its walls: nothing but the ground stops it in the preview.
	'earth-invid-discs-inside': fired(
		'The discs coming, in the dark of a house (#3296)',
		0.685,
		'pilot,0,90,2',
		{
			query: `${EARTH}&preview=shocktrooper&previewat=fire,0.66&previewon=234.8,31.1&shotpilot=room:living`
		}
	),
	'earth-invid-discs-front-phone': fired(
		'The discs coming, on a phone (#3296)',
		0.685,
		'-176:3:0,11,84,9',
		{ device: 'phone' }
	)
} satisfies Record<string, Scenario>;
