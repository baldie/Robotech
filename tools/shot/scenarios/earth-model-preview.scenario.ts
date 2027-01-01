import { EARTH, type Scenario } from './common.ts';

export const order = 1600;

/** "Model preview" (#3246) as you stand at the start; `more` is `&previewat=<act>,<k>` and the like. */
const show = (model: string, about: string, more = '', rest: Partial<Scenario> = {}): Scenario => ({
	about,
	query: `${EARTH}&preview=${model}${more}`,
	frame: 20,
	...rest
});
const trooper = 'shocktrooper';

/** The player's own armour and the blue one side by side, to tell the two blues apart. */
const beside = (seen: string, camera: string) =>
	show(
		'rand',
		`The player’s own Cyclone armour and the blue one side by side: ${seen} (#3392)`,
		'&shotdrive=whole&previewat=stand,0&previewon=4.8,3.3',
		{
			steps: [
				{ frame: 6, down: ['KeyX'] },
				{ frame: 9, up: ['KeyX'] }
			],
			frame: 130,
			camera
		}
	);

/**
 * The white and red Veritechs two by two (#4281): as painted beside one seat's colour, and
 * two more seats' together, from the front, the back and their right side.
 */
const VF1J_VIEWS = {
	front: { on: [0, -1], other: [0, 2], yaw: 90 },
	back: { on: [0, -1], other: [0, 2], yaw: 270 },
	side: { on: [-1, 0], other: [2, 0], yaw: 180 }
} as const;
const VF1J_PAIRS = { red: ['', 'blue'], seats: ['green', 'purple'] } as const;
const vf1j = Object.fromEntries(
	(['fighter', 'battloid'] as const).flatMap((shape) =>
		Object.entries(VF1J_VIEWS).flatMap(([view, { on, other, yaw }]) =>
			Object.entries(VF1J_PAIRS).map(([pair, [one, two]]) => {
				const apart = view === 'side' && shape === 'fighter' ? 8.5 : shape === 'fighter' ? 7 : 6;
				const [height, away] = shape === 'fighter' ? [4.5, 21] : [8, 25];
				return [
					`preview-vf1j-${shape}-${view}-${pair}`,
					show(
						`vf1j${shape}${one}`,
						`The white Veritech as a ${shape}, ${one || 'in its red'} and ${two}: ${view} (#4281)`,
						`&previewon=${26 + on[0] * apart},${on[1] * apart}&previewwith=vf1j${shape}${two},${other[0] * apart},${other[1] * apart}`,
						{ camera: `-270:${height}:0,${view === 'side' ? away + 5 : away},${yaw},-6` }
					)
				];
			})
		)
	)
);

/** The Alpha Fighter's Guardian and Battloid, and halfway into each (#4361), three paints abreast where there is room. */
const ALPHA_FORMS = {
	guardian: ['guardian-stand,0', 'as a Guardian'],
	battloid: ['battloid-stand,0', 'as a Battloid'],
	halfway: ['to-battloid,0.5', 'halfway from Guardian to Battloid'],
	unfolding: ['to-guardian,0.5', 'halfway from fighter to Guardian, in the air']
} as const;
const alphaForms = Object.fromEntries(
	Object.entries(ALPHA_FORMS).flatMap(([form, [at, seen]]) => {
		const y = form === 'unfolding' ? 14 : 4.5;
		const pair = `&previewat=${at}&previewon=-45,-5&previewwith=alphablue,0,10`;
		return [
			[
				`preview-alpha-${form}`,
				show('alpha', `The red and blue Alpha Fighters ${seen} (#4361)`, pair, {
					camera: `-341:${y}:0,17,70,-3`
				})
			],
			[
				`preview-alpha-${form}-back`,
				show('alphagreen', `The green and blue Alpha Fighters ${seen}, from behind (#4361)`, pair, {
					camera: `-341:${y}:0,17,240,-6`
				})
			]
		];
	})
);

/**
 * The Beta and Alpha Fighters side by side (#4336), on their wheels and in flight with them
 * away. Abreast, but one ahead of the other from the side, so neither hides the other.
 */
const FIGHTER_MOMENTS = {
	parked: { at: 'parked,0.5', y: 2, seen: 'parked' },
	folding: { at: 'takeoff,0.35', y: 5.5, seen: 'taking off, their wheels folding' },
	flying: { at: 'fly,0.5', y: 14, seen: 'in flight, their wheels away' }
} as const;
/** Out in the open behind where a run starts, clear of the town's walls. */
const ABREAST = '&previewon=-45,-5&previewwith=alphablue,0,14';
const fighters = Object.fromEntries(
	Object.entries(FIGHTER_MOMENTS).flatMap(([moment, { at, y, seen }]) =>
		(
			[
				['front', ABREAST, `-341:${y}:-2,24,90,-3`],
				['side', '&previewon=-39,0&previewwith=alphablue,-13,0', `-341:${y}:0,24,0,-3`],
				['below', ABREAST, `-341:${y}:-2,24,60,25`]
			] as const
		)
			.filter(([view]) => view !== 'below' || moment === 'flying')
			.map(([view, where, camera]) => [
				`preview-fighters-${moment}-${view}`,
				show(
					'beta',
					`The Beta and Alpha Fighters side by side, ${seen}: ${view} (#4336)`,
					`&previewat=${at}${where}`,
					{ camera }
				)
			])
	)
);

/** The three Royal Command Battloids abreast (#4359): Sera's, the black one between, and Corg's, in each of Earth's lights (#4264). */
const ROYAL_LIGHTS = { afternoon: 1, gold: 2, sunset: 3 } as const;
const ROYAL_VIEWS = { front: '16,90,0', back: '16,270,0', far: '60,90,-3' } as const;
const royals = Object.fromEntries(
	Object.entries(ROYAL_LIGHTS).flatMap(([light, wave]) =>
		Object.entries(ROYAL_VIEWS).map(([view, eye]) => [
			`preview-royals-${light}-${view}`,
			show(
				'royal',
				`The three Royal Command Battloids side by side, ${light}: ${view} (#4359)`,
				`&at=chase&wave=${wave}&previewat=stand,0&previewon=189,-8&previewwith=royalblack,0,8;royalgreen,0,16`,
				{ camera: `-341:4.6:0,${eye}`, frame: 60 }
			)
		])
	)
);

export default {
	'preview-shock-trooper': show(trooper, 'The Shock Trooper in the Earth town (#3246)', '', {
		hud: true
	}),
	'preview-shock-trooper-phone': show(
		trooper,
		'The Shock Trooper in the Earth town on a phone (#3246)',
		'',
		{ hud: true, device: 'phone' }
	),
	'preview-shock-trooper-size': show(
		trooper,
		'The player in the Cyclone armour and the Shock Trooper side by side, for size (#4289)',
		'&shotdrive=whole&previewat=stand,0&previewon=4.8,4.6',
		{
			steps: [
				{ frame: 6, down: ['KeyX'] },
				{ frame: 9, up: ['KeyX'] }
			],
			frame: 130,
			camera: 'pilot,13,96,-6'
		}
	),
	'preview-trooper': show('trooper', 'The plain Trooper, no guns, in the Earth town (#3246)'),
	'preview-shock-trooper-six': show(
		trooper,
		'Six Shock Troopers, to see what a crowd costs (#3246)',
		'&previews=6'
	),
	'preview-enforcer': show('enforcer', 'The Enforcer in the Earth town (#3247)', '', { hud: true }),
	'preview-enforcer-phone': show(
		'enforcer',
		'The Enforcer in the Earth town on a phone (#3247)',
		'',
		{ hud: true, device: 'phone' }
	),
	'preview-enforcer-down': show(
		'enforcer',
		'The Enforcer lying wrecked in the street (#3247)',
		'&previewat=wreck,0.5'
	),
	'preview-enforcer-size': show(
		'enforcer',
		'The pilot, the Scout and the Enforcer side by side, for size (#3247)',
		'&previewat=stand,0&previewon=12,-7&scoutshow=on&scoutat=stand,0&shotpilot=-175:0:-2:270',
		{ camera: '-174:3.9:3.6,17,90,-3' }
	),
	'preview-royal': show('royal', 'The Royal Command Battloid in the Earth town (#3427)', '', {
		hud: true
	}),
	'preview-royal-phone': show(
		'royal',
		'The Royal Command Battloid in the Earth town on a phone (#3427)',
		'',
		{ hud: true, device: 'phone' }
	),
	'preview-royal-pods': show(
		'royal',
		'The Royal Command Battloid’s back, its pods open and their missiles going (#3427)',
		'&previewat=pods,0.5&previewon=16',
		{ camera: '-172:7:0,11,238,-22' }
	),
	'preview-royal-down': show(
		'royal',
		'The Royal Command Battloid lying wrecked in the street (#3427)',
		'&previewat=wreck,0.5'
	),
	'preview-royal-size': show(
		'royal',
		'The pilot, the Scout, the Enforcer and the Royal Command Battloid side by side, for size (#3427)',
		'&previewat=stand,0&previewon=12,3&previewwith=enforcer,0,-11&scoutshow=on&scoutat=stand,0&shotpilot=-181:0:2.2:270',
		{ camera: '-174:3.9:3.6,17,90,-3' }
	),
	'preview-royal-flies': show(
		'royal',
		'The Royal Command Battloid in the air on its two balls of thrust (#3427)',
		'&previewat=fly,0.5&previewon=16',
		{ camera: '-172:6.5:0,14,215,-2' }
	),
	'preview-royal-green': show(
		'royalgreen',
		'The Royal Command Battloid in dark green and orange (#3429)',
		'',
		{ hud: true }
	),
	'preview-royal-green-phone': show(
		'royalgreen',
		'The Royal Command Battloid in dark green and orange, on a phone (#3429)',
		'',
		{ hud: true, device: 'phone' }
	),
	'preview-royal-both': show(
		'royal',
		'Both paints of the Royal Command Battloid side by side: front (#3429)',
		'&previewat=stand,0&previewon=16,-4&previewwith=royalgreen,0,8',
		{ camera: '-172:4.6:0,14,90,0' }
	),
	'preview-royal-both-back': show(
		'royal',
		'Both paints of the Royal Command Battloid side by side: back (#3429)',
		'&previewat=stand,0&previewon=16,-4&previewwith=royalgreen,0,8',
		{ camera: '-172:4.6:0,14,270,0' }
	),
	'preview-soldier': show('soldier', 'The Invid Soldier in the Earth town (#3255)', '', {
		hud: true
	}),
	'preview-soldier-phone': show(
		'soldier',
		'The Invid Soldier in the Earth town on a phone (#3255)',
		'',
		{ hud: true, device: 'phone' }
	),
	'preview-soldier-fires': show(
		'soldier',
		'The Invid Soldier with its right forearm up, firing (#3255)',
		'&previewat=fire,0.25'
	),
	'preview-soldier-down': show(
		'soldier',
		'The Invid Soldier lying wrecked in the street (#3255)',
		'&previewat=wreck,0.5'
	),
	'preview-soldier-six': show(
		'soldier',
		'Six Invid Soldiers, to see what a crowd costs (#3255)',
		'&previews=6'
	),
	'preview-soldier-size': show(
		'soldier',
		'The pilot and the Invid Soldier side by side, for size (#3255)',
		'&previewat=stand,0&previewon=0,2',
		{ camera: 'pilot,5,90,-4' }
	),
	'preview-rand': show('rand', 'The blue Cyclone armour, in the Earth town (#3392)', '', {
		hud: true
	}),
	'preview-rand-phone': show('rand', 'The blue Cyclone armour, on a phone (#3392)', '', {
		hud: true,
		device: 'phone'
	}),
	'preview-rand-fires': show(
		'rand',
		'The blue Cyclone armour, firing the gun on its left arm (#3392)',
		'&previewat=fire,0.36&previewon=3.2,1.9',
		{ camera: 'pilot,3.6,75,-4' }
	),
	'preview-rand-size': beside('front', 'pilot,5.5,96,-4'),
	'preview-rand-back': beside('back', 'pilot,5.5,276,-4'),
	'preview-rand-far': beside('front, from down the street', 'pilot,30,96,-6'),
	'preview-alpha': show('alpha', 'The red Alpha Fighter, parked in the Earth town (#3251)', '', {
		hud: true
	}),
	'preview-alpha-phone': show('alpha', 'The red Alpha Fighter on a phone (#3251)', '', {
		hud: true,
		device: 'phone'
	}),
	'preview-alpha-blue': show(
		'alphablue',
		'The blue Alpha Fighter, parked in the Earth town (#3251)',
		''
	),
	'preview-alpha-green': show(
		'alphagreen',
		'The green Alpha Fighter, parked in the Earth town (#3251)',
		''
	),
	'preview-alpha-lit': show(
		'alpha',
		'The Alpha Fighter from behind, its engines lit (#3251)',
		'&previewat=burn,0.5',
		{ camera: '-171:3:-1,10,245,-8' }
	),
	'preview-beta': show(
		'beta',
		'The blue Beta Fighter, parked beside its Alpha in the Earth town (#3252)',
		'',
		{ hud: true }
	),
	'preview-beta-phone': show('beta', 'The blue Beta Fighter on a phone (#3252)', '', {
		hud: true,
		device: 'phone'
	}),
	'preview-beta-red': show('betared', 'The red Beta Fighter beside its Alpha (#3252)'),
	'preview-beta-green': show('betagreen', 'The green Beta Fighter beside its Alpha (#3252)'),
	'preview-beta-size': show(
		'beta',
		'The Beta and Alpha Fighters together, for size (#3252)',
		'&previewat=parked,0.5',
		{ camera: '-168:2.5:-4,21,84,-14' }
	),
	'preview-beta-lit': show(
		'beta',
		'The Beta Fighter from behind, its engines lit (#3252)',
		'&previewat=burn,0.5',
		{ camera: '-164:3:0,13,245,-8' }
	),
	...royals,
	...fighters,
	...alphaForms,
	'preview-alpha-battloid-phone': show(
		'alpha',
		'The red Alpha Fighter as a Battloid, on a phone (#4361)',
		'&previewat=battloid-stand,0',
		{ hud: true, device: 'phone' }
	),
	...vf1j
} satisfies Record<string, Scenario>;
