import { EARTH, type Scenario } from './common.ts';

export const order = 1599;

/** The gas station north of the middle blocks: its forecourt is at (-142.65, 221.24), its front to -z. */
const ON = `${EARTH}&scout=off&gaspumps=on`;
/** 12 m off a pump, the sight on it. */
const AIMED = 'shotpilot=-128.05:0:221.24:267.4';
/** Enough rounds to set it off, one every 10 frames. */
const SHOTS = [0, 1, 2, 3, 4].map((k) => ({ frame: 6 + 10 * k, press: ['KeyZ'] }));
const FRONT = '-140:2.5:223,24,~205,-9';

/** A gas station whose pumps blow (#4019), and the wreck it is without the switch. */
export default {
	'earth-gas-station': {
		about: 'A gas station that stands whole, its pumps live (#4019)',
		query: `${ON}&shotpilot=-150:0:200:20`,
		frame: 20,
		camera: FRONT
	},
	'earth-gas-station-wreck': {
		about: 'The same gas station with the pumps’ switch off: today’s wreck (#3405)',
		query: `${EARTH}&scout=off&shotpilot=-150:0:200:20`,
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
	'earth-gas-fall': {
		about: 'The gas station sinking, both its pumps gone (#4019)',
		query: `${ON}&${AIMED}`,
		frameMs: 50,
		steps: SHOTS,
		frame: 168,
		camera: FRONT
	},
	'earth-gas-rubble': {
		about: 'What is left of the gas station (#4019)',
		query: `${ON}&${AIMED}`,
		frameMs: 50,
		steps: SHOTS,
		frame: 260,
		camera: FRONT
	}
} satisfies Record<string, Scenario>;
