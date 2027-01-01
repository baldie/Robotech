import { EARTH, type Scenario } from './common.ts';

export const order = 1590;

/** The Cyclone in armour's four moves (#4087): stood up by frame 60, `steps` after. */
const move = (
	about: string,
	steps: NonNullable<Scenario['steps']>,
	frame: number,
	camera: string | null = null,
	more = ''
): Scenario => ({
	about: `${about} (#4087)`,
	query: `${EARTH}&scout=off&shotdrive=whole${more}`,
	steps: [{ frame: 6, down: ['KeyX'] }, { frame: 9, up: ['KeyX'] }, ...steps],
	frame,
	...(camera ? { camera } : { hud: false })
});
const glide = (...keys: string[]): NonNullable<Scenario['steps']> => [
	{ frame: 90, down: [...keys, 'ShiftLeft'] }
];
const FROM_BEHIND = 'pilot,4.6,~0,-9';
/** One of its moves held on the model alone, from behind: a blow with nobody in the picture who dealt it. */
const held = (about: string, act: string, k: number): Scenario => ({
	about: `${about} (#4087)`,
	query: `${EARTH}&scout=off&preview=cyclone&previewat=${act},${k}`,
	frame: 24,
	// It stands 16 m down the street, facing where the run starts.
	camera: '-280:0.9:0,4.6,250,-9'
});

export default {
	'armour-bank-right': move('Banking to its right', glide('KeyD'), 130),
	'armour-bank-left': move('Banking to its left', glide('KeyA'), 130),
	'armour-bank-bend': move(
		'Banking through a bend',
		[...glide('KeyW'), { frame: 118, down: ['ArrowRight'] }],
		134
	),
	'armour-bank-fires': move(
		'Firing as it banks',
		[...glide('KeyD'), { frame: 118, down: ['KeyQ'] }],
		134
	),
	'armour-bank-stops': move(
		'Leaning back to stop',
		[...glide('KeyW'), { frame: 126, up: ['KeyW', 'ShiftLeft'] }],
		138,
		'pilot,4.6,~60,-7'
	),
	'armour-ready': move('Its change ends in a fighting stance', [], 66, FROM_BEHIND),
	'armour-ready-off': move(
		'The same moment with the moves off',
		[],
		66,
		FROM_BEHIND,
		'&armourmoves=off'
	),
	'armour-ready-skid': {
		about: 'Its change ending in a skid, its boots wide (#4087)',
		query: `${EARTH}&scout=off&shotdrive=whole`,
		steps: [
			{ frame: 5, down: ['ShiftLeft'] },
			{ frame: 66, up: ['ShiftLeft'], down: ['KeyX'] },
			{ frame: 69, up: ['KeyX'] }
		],
		frame: 124,
		camera: 'pilot,4.6,~0,-9'
	},
	'armour-knee': held('On one knee from a boot drop', 'kneel', 1),
	'armour-boots': held('Both boots together, coming down', 'drop', 1),
	'armour-hit-front': held('Hit in front', 'shovedback', 0.22),
	'armour-hit-behind': held('Hit from behind', 'shovedahead', 0.22),
	'armour-hit-left': held('Hit from its left', 'shovedright', 0.22),
	'armour-hit-right': held('Hit from its right', 'shovedleft', 0.22),
	'armour-ready-air': held('Changed in the air, its legs spread', 'readyair', 1)
} satisfies Record<string, Scenario>;
