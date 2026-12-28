import { EARTH, type Scenario } from './common.ts';

export const order = 1586;

/** One salvo into the Invid bunched down the street, and what they leave (#3436). `?shotbunch=` has a full belt, and a canister lying among them. */
const after = (about: string, frame: number, more: Partial<Scenario> = {}): Scenario => ({
	about,
	query: `${EARTH}&saddlegun=off&shotbunch=6`,
	frameMs: 50,
	steps: [
		{ frame: 2, down: ['KeyX'] },
		{ frame: 3, up: ['KeyX'] },
		{ frame: 28, down: ['KeyZ'] },
		{ frame: 29, up: ['KeyZ'] }
	],
	frame,
	hud: true,
	...more
});

export default {
	'earth-droplets': after('The street after a salvo (#3436): the beads the Invid leave', 110, {
		camera: '32:0.4:0,9,-75,-16'
	}),
	'earth-droplets-canister': after('Droplets beside a canister (#3436), close', 110, {
		camera: '34.2:0.05:-6.1,1.7,180,-30',
		hud: false
	}),
	'earth-droplets-close': after('Three of the beads on the street (#3436), close', 110, {
		camera: '32:0.05:6,2.4,0,-30',
		hud: false
	}),
	'earth-belt': after('Three canisters on the rider’s belt (#3436), on foot by the Cyclone', 20, {
		steps: [
			{ frame: 4, down: ['KeyF'] },
			{ frame: 5, up: ['KeyF'] }
		],
		camera: 'pilot,2.4,~65,-8'
	}),
	'earth-belt-ridden': after('...in the saddle (#3436)', 10, {
		steps: [],
		camera: 'pilot,3,~70,-12'
	}),
	'earth-belt-armour': after('...and in armour (#3436)', 40, {
		steps: [
			{ frame: 2, down: ['KeyX'] },
			{ frame: 3, up: ['KeyX'] }
		],
		camera: 'pilot,3.6,~70,-10'
	})
} satisfies Record<string, Scenario>;
