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
