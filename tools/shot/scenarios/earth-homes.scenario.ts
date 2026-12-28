import { EARTH, type Scenario } from './common.ts';

export const order = 1516;

export default {
	'earth-homes': {
		about: 'The middle of the Earth town (#2912): worn homes along the main street',
		query: EARTH,
		frame: 30,
		camera: '-6:1.7:2,0,-75,-1'
	},
	'earth-homes-air': {
		about: 'The four blocks of homes in the middle of the Earth town (#2912), from the air',
		query: EARTH,
		frame: 30,
		camera: '10:62:-165,0,0,-26'
	},
	'earth-homes-yard': {
		about: 'Between the back yards of the Earth town’s homes (#2912)',
		query: EARTH,
		frame: 30,
		camera: '-62:3.4:-42,0,62,-10'
	},
	'earth-homes-lane': {
		about: 'A back lane of the Earth town’s homes (#2912), a badly hurt one ahead',
		query: EARTH,
		frame: 30,
		camera: '60:2.2:86,0,150,-2'
	},
	'earth-homes-inside': {
		about: 'Through a home of the Earth town (#2912): its living room, lit by its broken windows',
		query: `${EARTH}&shotpilot=-42:0.3:61:20`,
		frame: 30
	},
	'earth-homes-hall': {
		about: 'A home’s hall and stair (#2912), from just inside its front door',
		query: `${EARTH}&shotpilot=-22.4:0.3:17.6:5`,
		frame: 30
	},
	'earth-homes-open': {
		about: 'Upstairs in a badly hurt home (#2912), its rooms open to the sky',
		query: `${EARTH}&shotpilot=-90.6:4.3:62:20`,
		frame: 30
	},
	'earth-homes-roofless': {
		about: 'In a bungalow with its roof gone (#2912), under the sky',
		query: `${EARTH}&shotpilot=-59:0.3:23:110`,
		frame: 30
	},
	'earth-homes-fall': {
		about: 'A home of the Earth town coming down (#2912), as the city’s buildings do',
		query: `${EARTH}&shotruin=12:falling`,
		frameMs: 100,
		frame: 30,
		camera: '30:7:6,0,125,-5'
	}
} satisfies Record<string, Scenario>;
