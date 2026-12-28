import { EARTH, type Scenario } from './common.ts';

export const order = 1585;

/**
 * The Cyclone in armour jumping onto the two-storey house left of where it starts
 * (#3299): stood up by frame 60, down the street from 90, and up to the side from 240.
 */
const jump = (about: string, frame: number, camera: string | null): Scenario => ({
	about,
	query: `${EARTH}&scout=off&shotdrive=whole`,
	steps: [
		{ frame: 6, down: ['KeyX'] },
		{ frame: 9, up: ['KeyX'] },
		{ frame: 90, down: ['KeyW'] },
		{ frame: 232, up: ['KeyW'] },
		{ frame: 262, down: ['KeyA', 'Space'] },
		{ frame: 297, up: ['Space'] },
		{ frame: 345, up: ['KeyA'], down: ['KeyD'] },
		{ frame: 372, up: ['KeyD'] }
	].filter((s) => s.frame < frame),
	frame,
	...(camera ? { camera } : { hud: true })
});

export default {
	'cyclone-jump-burn': jump(
		'The Cyclone in armour going up on its back thrusters, from behind (#3299)',
		286,
		'pilot,5,~12,-4'
	),
	'cyclone-jump-top': jump(
		'The Cyclone in armour at the top of its jump, its own camera, over the roof it is making for (#3299)',
		328,
		null
	),
	'cyclone-jump-fall': jump(
		'The Cyclone in armour coming down on a roof, from its side (#3299)',
		352,
		'pilot,6,~100,-4'
	),
	'cyclone-jump-roof': jump(
		'The Cyclone in armour standing on a two-storey roof (#3299)',
		450,
		'pilot,14,~140,-16'
	),
	'cyclone-jump-phone': {
		about: 'The Cyclone in armour on a phone, its Jump button in the thumb column (#3299)',
		query: `${EARTH}&scout=off&shotdrive=whole`,
		device: 'phone',
		steps: [
			{ frame: 6, touch: { x: 0.8, y: 0.945 } },
			{ frame: 8, touch: 'up' }
		],
		frame: 130,
		hud: true
	}
} satisfies Record<string, Scenario>;
