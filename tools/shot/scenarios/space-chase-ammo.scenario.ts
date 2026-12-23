import { type Scenario } from './common.ts';

export const order = 213;

// The space chase's ammo and crashes (#2611): the city's meters on its HUD.
const CHASE = 'intro=0';

export default {
	'space-chase-hud': {
		about: 'The space chase’s HUD at full bars (#2611): missiles, shield and hull, gun',
		query: CHASE,
		frame: 60,
		hud: true
	},
	'space-chase-spent': {
		about: 'The space chase two salvos and a long burst in (#2611): both bars down',
		query: CHASE,
		steps: [
			{ frame: 10, press: ['KeyZ'] },
			{ frame: 20, down: ['KeyQ'] },
			{ frame: 380, press: ['KeyZ'] }
		],
		frame: 400,
		hud: true
	},
	'space-chase-hud-phone': {
		about: 'The space chase’s HUD on a phone (#2611)',
		query: CHASE,
		frame: 60,
		hud: true,
		device: 'phone'
	},
	'space-chase-crash': {
		about:
			'Boosting in a hard turn into the SDF-1 until the Veritech is lost (#2611): the MIA stamp',
		query: `${CHASE}&at=breach`,
		frameMs: 48,
		steps: [{ frame: 1, down: ['ArrowUp', 'ShiftLeft', 'KeyD'] }],
		frame: 260,
		hud: true
	}
} satisfies Record<string, Scenario>;
