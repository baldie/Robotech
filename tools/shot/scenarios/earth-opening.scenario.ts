import { EARTH, type Scenario } from './common.ts';

export const order = 1625;

/** The opening on Earth (#2913), at a frame of 100 ms. */
const opening = (about: string, frame: number, more: Partial<Scenario> = {}): Scenario => ({
	about,
	query: `${EARTH}&at=opening`,
	frame,
	frameMs: 100,
	...more
});
/** A press of the Use skips the landing: the player has the yard from here. */
const SKIP = [
	{ frame: 9, down: ['KeyF'] },
	{ frame: 10, up: ['KeyF'] }
];

/** The cell taken from the far side of it, carried straight to the Cyclone and poured in. */
const FETCH = [
	...SKIP,
	{ frame: 12, down: ['KeyF'] },
	{ frame: 13, up: ['KeyF'] },
	{ frame: 14, down: ['KeyW'] },
	{ frame: 60, up: ['KeyW'] },
	{ frame: 64, down: ['KeyF'] },
	{ frame: 65, up: ['KeyF'] }
];
const fetched = { query: `${EARTH}&at=opening&shotpilot=-722.73:0:-644.02:189.9` };

export default {
	'earth-opening-land': opening('One comes down past the crates (#2913), its shadow first', 14),
	'earth-opening-eye': opening('Its eye goes over the crates (#2913), and stops', 48),
	'earth-opening-yard': opening('The player has the yard (#2913), hidden, the patrol outside', 14, {
		steps: SKIP,
		hud: true
	}),
	'earth-opening-out': opening('What there is to find (#2913), from the hiding place', 14, {
		query: `${EARTH}&at=opening&shotpilot=-745:0:-645:105`,
		steps: SKIP,
		hud: true
	}),
	'earth-opening-bike': opening('The empty Cyclone (#2913), left among the crates', 14, {
		steps: SKIP,
		camera: '-727:0.6:-668.5,5,60,-14'
	}),
	'earth-opening-cell': opening('The one cell (#2913), in a nook of the crates', 14, {
		steps: SKIP,
		camera: '-722.9:0.3:-645,6,125,-14'
	}),
	'earth-opening-fill': opening(
		'The cell carried back and poured in (#2913), one press from starting',
		68,
		{
			...fetched,
			steps: FETCH,
			hud: true
		}
	),
	'earth-opening-engine': opening('The engine catches (#2913), close', 84, {
		...fetched,
		steps: [...FETCH, { frame: 68, down: ['KeyF'] }, { frame: 69, up: ['KeyF'] }]
	}),
	'earth-opening-turn': opening('They all turn (#2913)', 104, {
		...fetched,
		steps: [...FETCH, { frame: 68, down: ['KeyF'] }, { frame: 69, up: ['KeyF'] }]
	}),
	'earth-opening-town': opening(
		'Where the opening leaves off (#2913): outside the ruins, riding',
		122,
		{
			...fetched,
			steps: [...FETCH, { frame: 68, down: ['KeyF'] }, { frame: 69, up: ['KeyF'] }]
		}
	),
	'earth-opening-phone': opening('The yard (#2913) on a phone held sideways', 14, {
		steps: SKIP,
		hud: true,
		device: 'phone-landscape'
	})
} satisfies Record<string, Scenario>;
