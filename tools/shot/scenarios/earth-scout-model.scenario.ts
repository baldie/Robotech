import { EARTH, type Scenario } from './common.ts';

export const order = 1590;

/** The Invid Scout's own model (#3119), held at a moment: `at` is `?scoutat=`. */
const show = (
	at: string,
	camera: string,
	about: string,
	more: Partial<Scenario> = {}
): Scenario => ({
	about,
	query: `${EARTH}&scoutshow=on&scoutat=${at}`,
	frame: 20,
	camera,
	...more
});

/** How the ones that hunt you carry themselves (#2909), each held at its plainest. */
const BODY = '-175:1.35:1,6.5,40,-8';

export default {
	'scout-body-rounds': show('rounds,0.1', BODY, 'An Invid Scout on its rounds (#2909)'),
	'scout-body-notice': show(
		'notice',
		BODY,
		'An Invid Scout that has just noticed something (#2909)'
	),
	'scout-body-search': show('search,0.2', BODY, 'An Invid Scout searching (#2909)'),
	'scout-body-chase': show('chase,0.2', BODY, 'An Invid Scout coming for you (#2909)'),
	'scout-body-tend': show(
		'tend,0.2',
		BODY,
		'An Invid Scout bent over a Flower of Life, as one tends it (#3228)'
	),
	'scout-body-raise': show('raise,1', BODY, 'An Invid Scout, claw up to strike (#2909)'),
	'scout-body-strike': show('strike,1', BODY, 'An Invid Scout, claw down (#2909)'),
	'scout-body-flinch': show('flinch', BODY, 'An Invid Scout as it is hit (#2909)'),
	'scout-body-hurt': show('hurt,0.1', BODY, 'An Invid Scout badly hurt (#2909)'),
	'scout-body-down': show('down,1', BODY, 'An Invid Scout brought down (#2909)'),
	'scout-fly-front': show(
		'fly,1',
		'-175:3.4:1,8,90,-18',
		'An Invid Scout flying, from in front (#3301)'
	),
	'scout-fly-back': show(
		'fly,1',
		'-175:3.4:1,8,-90,-14',
		'An Invid Scout flying, from behind (#3301)'
	),
	'scout-fly-side': show(
		'fly,1',
		'-175:3.4:1,8,0,-4',
		'An Invid Scout flying, from its side (#3301)'
	),
	'scout-fly-roof': {
		about: 'An Invid Scout that saw you on a roof, on its way up (#3301)',
		query: `${EARTH}&shotpilot=-136.5:4:47.5:226&shotbleed=-148.5:36:46`,
		frame: 36,
		frameMs: 100,
		camera: '-139:3.5:44,15,20,-8'
	},
	'scout-front': show('stand', '-175:1.35:1,6,90,-4', 'The Invid Scout (#3119) from the front'),
	'scout-side': show('stand', '-175:1.35:1,6,0,-4', 'The Invid Scout (#3119) from its side'),
	'scout-back': show('stand', '-175:1.35:1,6,-90,-8', 'The Invid Scout (#3119) from behind'),
	'scout-quarter': show('stand', '-175:1.35:1,6,40,-12', 'The Invid Scout (#3119), three-quarter'),
	'scout-side-right': show(
		'stand',
		'-175:1.35:1,6,180,-4',
		'The Invid Scout (#3119) from its other side'
	),
	'scout-back-quarter': show(
		'stand',
		'-175:1.35:1,6,-50,-12',
		'The Invid Scout (#3119), three-quarter from behind'
	),
	'scout-above': show(
		'stand',
		'-175:1.35:1,6,90,-88',
		'The Invid Scout (#3119) from straight above'
	),
	'scout-below': show(
		'stand',
		'-175:1.35:1,6,90,88',
		'The Invid Scout (#3119) from straight below'
	),
	'scout-reach': show('reach', '-175:1.35:1,6.5,40,-8', 'The Invid Scout reaching (#3119)'),
	'scout-walk': show('walk,0.42', '-175:1.35:1,6,60,-6', 'The Invid Scout in a step (#3119)'),
	'scout-crowd': {
		about: 'Twelve Invid Scouts (#3119), as you stand at the start',
		query: `${EARTH}&scoutshow=on&scouts=12`,
		frame: 20
	},
	'scout-model-phone': {
		about: 'The Invid Scout on a phone (#3119), as you stand at the start',
		query: `${EARTH}&scoutshow=on&scoutat=stand`,
		frame: 20,
		hud: true,
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
