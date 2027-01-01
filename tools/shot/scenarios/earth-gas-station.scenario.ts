import { EARTH, type Scenario } from './common.ts';

export const order = 1599;

/** The gas station north of the middle blocks: its forecourt is at (-142.65, 221.24), its front to -z. */
const ON = `${EARTH}&scout=off`;
/** 12 m off a pump, the sight on it. */
const AIMED = 'shotpilot=-128.05:0:221.24:267.4';
/** Enough rounds to set it off, one every 10 frames. */
const SHOTS = [0, 1, 2, 3].map((k) => ({ frame: 6 + 10 * k, press: ['KeyZ'] }));
const FRONT = '-140:2.5:223,24,~205,-9';

/** An Enforcer out of the picture fires at where the pilot stood, and a pump is in the way (#4345). */
const invid = (about: string, frame: number, frameMs?: number): Scenario => ({
	about,
	query: `${EARTH}&shotenforcer=30,gas`,
	frame,
	...(frameMs ? { frameMs } : {}),
	camera: '-148:2.5:221,32,~8,-8'
});

/** A gas station whose pumps blow (#4019, for everyone since #4345), the wreck it is with them off, and an Invid's shot setting one off. */
export default {
	'earth-gas-station': {
		about: 'A gas station that stands whole, its pumps live (#4019)',
		query: `${ON}&shotpilot=-150:0:200:20`,
		frame: 20,
		camera: FRONT
	},
	'earth-gas-station-wreck': {
		about: 'The same gas station with `?gaspumps=off`: the wreck it was (#3405)',
		query: `${EARTH}&scout=off&gaspumps=off&shotpilot=-150:0:200:20`,
		frame: 20,
		camera: FRONT
	},
	'earth-gas-station-walk': {
		about: 'The whole gas station (#4019) as the pilot walks up to it',
		query: `${ON}&shotpilot=-137:0:204:345`,
		frame: 30,
		hud: true
	},
	'earth-gas-blast': {
		about: 'A gas pump going up (#4019), a few rounds from the hand blaster in it',
		query: `${ON}&${AIMED}`,
		frameMs: 50,
		steps: SHOTS,
		frame: 42,
		hud: true
	},
	'earth-gas-rubble': {
		about: 'What is left of the gas station (#4019)',
		query: `${ON}&${AIMED}`,
		frameMs: 100,
		steps: SHOTS,
		frame: 150,
		camera: FRONT
	},
	'earth-gas-invid-before': invid('The gas station with Invid in among its pumps (#4345)', 28),
	'earth-gas-invid-beam': invid('...an Invid’s beam on a pump (#4345)', 33),
	'earth-gas-invid-blast': invid('...the pump going up (#4345)', 38),
	'earth-gas-invid-rubble': invid('...and what is left of it (#4345)', 190, 100)
} satisfies Record<string, Scenario>;
