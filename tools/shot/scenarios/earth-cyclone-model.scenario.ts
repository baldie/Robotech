import { EARTH, type Scenario } from './common.ts';

export const order = 1582;

/** The Cyclone's own model (#3068), held at a moment of its change: `at` is `?cycloneat=`. */
const show = (at: string, about: string, more: Partial<Scenario> = {}): Scenario => ({
	about,
	query: `${EARTH}&cycloneshow=on&cycloneat=${at}`,
	frame: 20,
	camera: '-175:0.9:-1.2,4.6,40,-10',
	...more
});

export default {
	'cyclone-model': show('0', 'The Cyclone (#3068) as a motorcycle, its rider up'),
	'cyclone-change-1': show('0.3', 'The Cyclone 0.3 of the way through its change (#3068)'),
	'cyclone-change-2': show('0.55', 'The Cyclone 0.55 of the way through its change (#3068)'),
	'cyclone-change-3': show('0.8', 'The Cyclone 0.8 of the way through its change (#3068)'),
	'cyclone-battloid': show('1', 'The Cyclone as a Battloid (#3068)'),
	'cyclone-steer': show(
		'0,1,0.5',
		'The Cyclone at full lock to the right, its wheels rolled on (#3068)'
	),
	'cyclone-rider': show('0', "The Cyclone's rider alone (#3068)", {
		camera: '-175:1:2,3.2,65,-4'
	}),
	'cyclone-model-phone': {
		about: 'The Cyclone and its rider on a phone (#3068), as you stand at the start',
		query: `${EARTH}&cycloneshow=on&cycloneat=1`,
		frame: 20,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
