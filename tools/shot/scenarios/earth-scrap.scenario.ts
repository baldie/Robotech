import { EARTH, type Scenario } from './common.ts';

export const order = 1587;

/** One part of a kind (#3438), its shine half way over it: `?shotscrap=` stands the pilot before it. */
const at = (
	kind: string,
	about: string,
	camera: string,
	more: Partial<Scenario> = {}
): Scenario => ({
	about: `${about} (#3438), shining`,
	query: `${EARTH}&scout=off&shotscrap=${kind}`,
	frameMs: 100,
	steps: [],
	frame: 30,
	camera,
	...more
});
/** The pilot's own eyes, down at it; and over their shoulder. */
const EYES = 'pilot,0,~0,-28';
/** ...at one down by their feet. */
const DOWN = 'pilot,0,~0,-50';
const BEHIND = 'pilot,2.4,~28,-20';
const HOLDING = [{ frame: 4, down: ['KeyF'] }];

export default {
	'earth-scrap-car': at('car', 'A dead car’s engine', EYES, { frame: 45 }),
	'earth-scrap-pump': at('pump', 'The petrol pump left standing', EYES, { frame: 51 }),
	'earth-scrap-rubble': at('rubble', 'A heap in a ruin', DOWN, { frame: 24 }),
	'earth-scrap-copier': at('copier', 'A printer in the back of a ruined shop', EYES, { frame: 29 }),
	'earth-scrap-dumpster': at('dumpster', 'An overturned dumpster', DOWN, { frame: 28 }),
	'earth-scrap-transformer': at('transformer', 'A transformer cabinet', EYES, { frame: 50 }),
	'earth-scrap-generator': at('generator', 'A generator', EYES, { frame: 53 }),
	'earth-scrap-pipes': at('pipes', 'Pipes on a wall', EYES, { frame: 47 }),
	'earth-scrap-panel': at('panel', 'An open panel on a wall', EYES, { frame: 22 }),
	'earth-scrap-fridge': at('fridge', 'A fridge', EYES, { frame: 57 }),
	'earth-scrap-room': at('tv:far', 'The shine across a room', 'pilot,0,~0,-6', { frame: 44 }),
	'earth-scrap-street': at('car:far', 'The shine on a wreck in the street', 'pilot,0,~0,-6', {
		frame: 45
	}),
	'earth-scrap-hold': at('car', 'Half way through a salvage', BEHIND, {
		steps: HOLDING,
		frame: 18,
		hud: true
	}),
	'earth-scrap-out': at('car', 'The scrap coming out', 'pilot,2.6,~100,-14', {
		steps: HOLDING,
		frame: 31,
		hud: true
	}),
	'earth-scrap-got': at('car', 'What was got', BEHIND, { steps: HOLDING, frame: 39, hud: true }),
	'earth-scrap-empty': at('car:empty', 'An emptied car', EYES, { frame: 20 })
} satisfies Record<string, Scenario>;
