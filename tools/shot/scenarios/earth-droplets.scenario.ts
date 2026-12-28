import { EARTH, type Scenario } from './common.ts';

export const order = 1586;

/** One salvo into the Invid bunched down the street, and what they leave (#3436). `?shotbunch=` has a full belt, and a canister lying among them. */
const after = (about: string, frame: number, more: Partial<Scenario> = {}): Scenario => ({
	about,
	query: `${EARTH}&saddlegun=off&shotbunch=6`,
	steps: [
		{ frame: 2, down: ['KeyX'] },
		{ frame: 4, up: ['KeyX'] },
		{ frame: 70, down: ['KeyZ'] },
		{ frame: 73, up: ['KeyZ'] }
	],
	frame,
	hud: true,
	...more
});

export default {
	'earth-droplets': after('The street after a salvo (#3436): the beads the Invid leave', 190, {
		camera: '32:0.4:0,11,-75,-14'
	}),
	'earth-droplets-canister': after('Droplets beside a canister (#3436), close', 190, {
		camera: '33:0.15:2,3.2,-70,-16',
		hud: false
	}),
	'earth-belt': after('Three canisters on the rider’s belt (#3436), on foot by the Cyclone', 60, {
		steps: [
			{ frame: 4, down: ['KeyF'] },
			{ frame: 8, up: ['KeyF'] }
		],
		frame: 50,
		camera: 'pilot,2.4,~25,-6'
	}),
	'earth-belt-ridden': after('...in the saddle (#3436)', 10, {
		steps: [],
		camera: 'pilot,3,~35,-10'
	}),
	'earth-belt-armour': after('...and in armour (#3436)', 65, { camera: 'pilot,3.6,~35,-8' })
} satisfies Record<string, Scenario>;
