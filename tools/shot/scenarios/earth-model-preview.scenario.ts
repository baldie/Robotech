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
		'&previewat=stand,0&previewon=3.2,1.9',
		{ camera: 'pilot,5,75,-4' }
	),
	'preview-rider': show(
		'rider',
		'The other rider in Cyclone armour, in the Earth town (#3248)',
		'',
		{
			hud: true
		}
	),
	'preview-rider-phone': show(
		'rider',
		'The other rider in Cyclone armour, on a phone (#3248)',
		'',
		{ hud: true, device: 'phone' }
	),
	'preview-rider-fires': show(
		'rider',
		'The other rider in Cyclone armour, both launchers firing (#3248)',
		'&previewat=fire,0.36'
	),
	'preview-rider-size': show(
		'rider',
		'The player’s own Cyclone armour and the other rider side by side, for size (#3248)',
		'&shotdrive=whole&previewat=stand,0&previewon=4.8,3.3',
		{
			steps: [
				{ frame: 6, down: ['KeyX'] },
				{ frame: 9, up: ['KeyX'] }
			],
			frame: 130,
			camera: 'pilot,5.5,96,-4'
		}
	),
	'preview-rook': show('rook', 'Rook in her Cyclone armour, in the Earth town (#3249)', '', {
		hud: true
	}),
	'preview-rook-phone': show('rook', 'Rook in her Cyclone armour, on a phone (#3249)', '', {
		hud: true,
		device: 'phone'
	}),
	'preview-rook-fires': show(
		'rook',
		'Rook in her Cyclone armour, firing the Gallant (#3249)',
		'&previewat=fire,0.36&previewon=3.2,1.9',
		{ camera: 'pilot,3.6,75,-4' }
	),
	'preview-rook-size': show(
		'rook',
		'The player’s own Cyclone armour and Rook’s side by side, for size (#3249)',
		'&shotdrive=whole&previewat=stand,0&previewon=4.8,3.3',
		{
			steps: [
				{ frame: 6, down: ['KeyX'] },
				{ frame: 9, up: ['KeyX'] }
			],
			frame: 130,
			camera: 'pilot,5.5,96,-4'
		}
	),
	'preview-rand': show('rand', 'Rand in his Cyclone armour, in the Earth town (#3250)', '', {
		hud: true
	}),
	'preview-rand-phone': show('rand', 'Rand in his Cyclone armour, on a phone (#3250)', '', {
		hud: true,
		device: 'phone'
	}),
	'preview-rand-fires': show(
		'rand',
		'Rand in his Cyclone armour, firing the gun on his left arm (#3250)',
		'&previewat=fire,0.36&previewon=3.2,1.9',
		{ camera: 'pilot,3.6,75,-4' }
	),
	'preview-rand-size': show(
		'rand',
		'The player’s own Cyclone armour and Rand’s side by side, for size (#3250)',
		'&shotdrive=whole&previewat=stand,0&previewon=4.8,3.3',
		{
			steps: [
				{ frame: 6, down: ['KeyX'] },
				{ frame: 9, up: ['KeyX'] }
			],
			frame: 130,
			camera: 'pilot,5.5,96,-4'
		}
	),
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
	)
} satisfies Record<string, Scenario>;
