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

/** The cell comes to them from the far side of it (#3436), is brought straight to the Cyclone, and a hold pours it in. */
const FETCH = [
	...SKIP,
	{ frame: 14, down: ['KeyW'] },
	{ frame: 60, up: ['KeyW'] },
	{ frame: 64, down: ['KeyF'] },
	{ frame: 75, up: ['KeyF'] }
];
/** ...and started: the ride (#2914) begins 49 frames on. */
const START = [...FETCH, { frame: 78, down: ['KeyF'] }, { frame: 79, up: ['KeyF'] }];
/** ...and, in the close shot of the engine, the menu's Skip opening, then up the street into a dead car: on foot by it (#4331). */
const TO_TOWN = [
	...START,
	{ frame: 95, press: ['Escape'] },
	{ frame: 97, click: '#skip-opening' },
	{ frame: 101, down: ['ShiftLeft'] }
];
const RIDES = 128;
const fetched = { query: `${EARTH}&at=opening&shotpilot=-914.73:0:-834.02:189.9` };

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
		77,
		{
			...fetched,
			steps: FETCH,
			hud: true
		}
	),
	'earth-opening-engine': opening('The engine catches (#2913), close', 95, {
		...fetched,
		steps: START
	}),
	'earth-opening-turn': opening('They all turn (#2913)', 115, {
		...fetched,
		steps: START
	}),
	...Object.fromEntries(
		(
			[
				['fence', 'Off between the crates, the first of them over the fence', 9],
				['tunnel', 'Down the tunnel, one behind', 40],
				['bend', 'In the bend, a claw coming down', 57],
				['swing', '...and again', 79],
				['mouth', 'Out into the day, its last swing at the mouth', 108],
				['rocks', 'The rocks come down behind it', 116],
				['stunned', 'It stands stunned: the breath', 126],
				['round', 'The eye comes round, the Invid after them', 195],
				['ahead', 'The town ahead, from the player’s own seat', 235]
			] as const
		).map(([name, about, at]) => [
			`earth-ride-${name}`,
			opening(`${about} (#2914)`, RIDES + at, { ...fetched, steps: START })
		])
	),
	'earth-opening-town': opening('The controls are the player’s (#2914): outside the ruins', 411, {
		...fetched,
		steps: START,
		hud: true
	}),
	'earth-opening-foot': opening(
		'On foot in the town after the close shot of the engine (#4331): the pilot whole, beside a dead car',
		190,
		{ ...fetched, steps: TO_TOWN, camera: 'pilot,2.2,~35,-20', hud: true }
	),
	'earth-opening-foot-down': opening(
		'...the eye close in and looking down (#4331): the ground whole to the bottom of the screen',
		190,
		{ ...fetched, steps: TO_TOWN, camera: 'pilot,0.9,~18,-30', hud: true }
	),
	'earth-opening-foot-low': opening(
		'...and low over the ground (#4331): the same, and the grass by the eye',
		190,
		{ ...fetched, steps: TO_TOWN, camera: 'pilot,2.2,~15,-12,0.3', hud: true }
	),
	'earth-opening-phone': opening('The yard (#2913) on a phone held sideways', 14, {
		steps: SKIP,
		hud: true,
		device: 'phone-landscape'
	})
} satisfies Record<string, Scenario>;
