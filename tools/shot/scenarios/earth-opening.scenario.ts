import { openingBike, openingCans } from '../../../src/core/earth/opening.ts';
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

/** Straight to the Cyclone, a canister picked up on the way (#4505), and a hold that pours it in. */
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
const bike = openingBike();
/** From (x, z) off the Cyclone, looking at a spot. */
const from = (x: number, z: number, to: { x: number; z: number }) => ({
	query: `${EARTH}&at=opening&shotpilot=${(bike.x + x).toFixed(2)}:0:${(bike.z + z).toFixed(2)}:${((Math.atan2(to.x - bike.x - x, to.z - bike.z - z) * 180) / Math.PI).toFixed(1)}`
});
/** Across the yard from it, a canister on the way. */
const fetched = from(-4, 24.5, bike);
const [can, other] = openingCans();

export default {
	'earth-opening-land': opening('One comes down past the fence (#2913), its shadow first', 14),
	'earth-opening-eye': opening('Its eye goes along the fence (#2913), right to left', 32),
	'earth-opening-order': opening('Its light out, the Regis has them search (#4330)', 50),
	'earth-opening-yard': opening('The player has the yard (#2913), hidden, the patrol outside', 14, {
		steps: SKIP,
		hud: true
	}),
	'earth-opening-out': opening('What there is to find (#2913), from the hiding place', 14, {
		query: `${EARTH}&at=opening&shotpilot=-745:0:-645:105`,
		steps: SKIP,
		hud: true
	}),
	'earth-opening-cans': opening(
		'The canisters near the Cyclone (#4505), from the hiding place',
		40,
		{ ...from(-18, 23.5, can!), steps: SKIP, hud: true }
	),
	'earth-opening-cans-near': opening('The same, a few steps off', 40, {
		...from(-9, 12, other!),
		steps: SKIP,
		hud: true
	}),
	'earth-opening-bike': opening('The empty Cyclone (#2913), left among the crates', 14, {
		steps: SKIP,
		camera: '-727:0.6:-668.5,5,60,-14'
	}),
	// Up to the press going down: a capture ends before its last step would.
	'earth-opening-fill': opening('A canister poured in (#4330, #4505), the gauge rising', 71, {
		...fetched,
		steps: FETCH.slice(0, -1),
		hud: true
	}),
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
				['tunnel', 'Down the tunnel, its discs going by (#4337)', 41],
				['bend', 'In the bend, a claw coming down', 59],
				['volley', 'Its discs again, to the mouth (#4337)', 92],
				['mouth', 'Out into the day, its last disc on the mouth’s top (#4337)', 97],
				['rocks', 'The rocks come down for it, behind it', 104],
				['stunned', 'It stands stunned: the breath', 110],
				['dust', 'Away over the sand, the Cyclone’s dust behind it (#4337)', 126],
				['round', 'The eye comes round, the Invid after them', 153],
				['ahead', 'The town ahead, from the player’s own seat', 180]
			] as const
		).map(([name, about, at]) => [
			`earth-ride-${name}`,
			opening(`${about} (#2914)`, RIDES + at, { ...fetched, steps: START })
		])
	),
	'earth-opening-town': opening('The controls are the player’s (#2914): the town ahead', 320, {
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
