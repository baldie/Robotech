import { EARTH, type Scenario } from './common.ts';

export const order = 1910;

/** City 5's hive (#4365, Experimental `?alphahives=on`): its middle is at (-122, -296), the town to the north of it. */
const ON = `${EARTH}&at=chase&alphahives=on`;
/** In the three lights the town is fought in (#4264): wave 1's afternoon, wave 4's gold, wave 7's sunset. */
const lights = (name: string, about: string, rest: string): Record<string, Scenario> =>
	Object.fromEntries(
		['', '-gold', '-sunset'].map((word, k) => [
			`earth-hive-${name}${word}`,
			{
				about: `${about}, in ${['the afternoon', 'gold light', 'the sunset'][k]} (#4365)`,
				query: `${ON}${k ? `&wave=${[1, 4, 7][k]}` : ''}&${rest}`,
				frame: 30
			}
		])
	);

/** The Invid hive in its crater out in the ruins (#4365). */
export default {
	...lights('across', 'The hive from the far side of the town', 'shotcam=285:2.5:6,0,234,4'),
	...lights('edge', 'The hive from the edge of its crater', 'shotcam=-89.6:8:-240,0,238,2'),
	...lights(
		'pilot',
		'The hive from a pilot’s own height, at a way in',
		'shotcam=-225.9:1.7:-324.2,0,75,8'
	),
	// The raid (#4366). None looks at a guard.
	'earth-hive-mouth': {
		about: 'The big way into the hive, from the crater’s edge (#4366)',
		query: `${ON}&shotcam=-192:3:-315,0,75,6`,
		frame: 30
	},
	'earth-hive-low': {
		about: 'The low way into the hive, which only a Cyclone fits through (#4366)',
		query: `${ON}&shotcam=-90:1.8:-249,0,218,2`,
		frame: 30
	},
	'earth-hive-chamber': {
		about: 'The chamber from its middle: two heaps of its canisters and the big way out (#4366)',
		query: `${ON}&shotpilot=-112:0:-293.3:255`,
		frame: 30
	},
	'earth-hive-thief': {
		about: 'The pilot by a heap of the hive’s canisters (#4366)',
		query: `${ON}&shotpilot=-142.5:0:-288.1:291`,
		frame: 30,
		hud: true
	},
	// How the inside looks (#4367). None looks at a guard.
	'earth-hive-wall': {
		about:
			'The chamber’s wall up close: its skin, ribs and sparks, a trunk, and the sleepers’ pods at its foot, an enemy design, so never posted (#4367, #4502)',
		query: `${ON}&shotcam=-122:4:-262,9,0,-4`,
		frame: 30
	},
	'earth-hive-core': {
		about: 'The core in the chamber’s crown, from the floor (#4367)',
		query: `${ON}&shotcam=-122:47:-296,40,40,66`,
		frame: 30
	},
	'earth-hive-out': {
		about: 'The low way out of the hive, from inside (#4367)',
		query: `${ON}&shotcam=-102.6:2.2:-277.2,0,22,6`,
		frame: 30
	},
	// Its earth and its stalks (#4529).
	'earth-hive-ground': {
		about: 'Where the hive’s earth gives way to the land, up close (#4529)',
		query: `${ON}&shotcam=-50:3:-250,0,215,-14`,
		frame: 30
	},
	'earth-hive-above': {
		about: 'The crater’s edge and its stalks from above, the sand on one side (#4529)',
		query: `${ON}&shotcam=-48:0:-275,62,290,-52`,
		frame: 30
	},
	'earth-hive-stalks': {
		about: 'The stalks’ heads up close, from behind and from the side (#4529)',
		query: `${ON}&shotcam=-46:14:-289,14,0,2`,
		frame: 30
	},
	'earth-hive-hollow': {
		about: 'A stalk’s face, with its hollow, against the sky (#4529)',
		query: `${ON}&shotcam=-61:14:-253,12,290,8`,
		frame: 30
	},
	'earth-hive-rising': {
		about: 'A wave setting out from the crown of the hive (#4365), from down the main street',
		query: `${ON}&wave=7&shotcam=40:2.5:-60,0,216,9`,
		frame: 60,
		frameMs: 100
	},
	'earth-hive-alarm': {
		about: 'The hive alarmed by a shot (#4365): its flowers shut, its guards on their way',
		query: `${ON}&shotpilot=-69.6:0:-206:210`,
		frame: 90,
		steps: [{ frame: 10, press: ['KeyZ'] }],
		hud: true
	}
} satisfies Record<string, Scenario>;
