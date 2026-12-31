import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';

export const order = 1593;

/**
 * The rider's shooting stance (#4081): a shot fired (Z) on the Earth town's
 * street, 30 frames a second. `-off` is the same moment without it (`?gunstance=off`).
 */
const TOWN = `${EARTH}&scout=off`;
const SHOT = 24;

const pose = (
	about: string,
	camera: string | null,
	{ steps = [], frame = SHOT + 9, query = TOWN }: Partial<Scenario> = {}
): Scenario => ({
	about: `The rider's shooting stance: ${about} (#4081)`,
	query,
	steps: [...steps, { frame: SHOT, press: ['KeyZ'] }]
		.filter((s) => s.frame < frame)
		.sort((a, b) => a.frame - b.frame),
	frame,
	frameMs: 1000 / 30,
	...(camera ? { camera } : { hud: true })
});

const SIDE = 'pilot,3,~90,-4,1';
const FRONT = 'pilot,3,~150,-4,1';
const OFF = `${TOWN}&gunstance=off`;

const hold = (...keys: string[]): Step[] => [{ frame: 4, down: keys }];
/** The mouse tips the look: up for a positive `by`, a fraction of the screen's height. */
const tip = (by: number): Step[] => [
	{ frame: 4, mouse: { x: 0.5, y: 0.5 + by / 2 } },
	{ frame: 6, mouse: { x: 0.5, y: 0.5 - by / 2 } }
];
/** Four more shots, as fast as it fires. */
const burst: Step[] = [8, 16, 24, 32].map((n) => ({ frame: SHOT + n, press: ['KeyZ'] }));

export default {
	'rider-stance': pose('standing, as the player sees it', null),
	'rider-stance-off': pose('as rider-stance, off', null, { query: OFF }),
	'rider-stance-front': pose('standing, from the front', FRONT),
	'rider-stance-side': pose('standing, from the left', SIDE),
	'rider-stance-right': pose('standing, from the right', 'pilot,3,~-90,-4,1'),
	'rider-stance-side-off': pose('as rider-stance-side, off', SIDE, { query: OFF }),
	'rider-stance-up': pose('looking up', SIDE, { steps: tip(0.5) }),
	'rider-stance-down': pose('looking down', SIDE, { steps: tip(-0.4) }),
	'rider-stance-steep': pose('looking as far up as they can', SIDE, { steps: tip(0.96) }),
	'rider-stance-up-chase': pose('looking up, as the player sees it', null, {
		steps: tip(0.5)
	}),
	'rider-stance-burst': pose('the fifth shot of a burst', null, { steps: burst, frame: SHOT + 35 }),
	'rider-stance-run': pose('running', SIDE, { steps: hold('KeyW', 'ShiftLeft') }),
	'rider-stance-run-chase': pose('running, as the player sees it', null, {
		steps: hold('KeyW', 'ShiftLeft')
	}),
	'rider-stance-strafe': pose('strafing left', FRONT, { steps: hold('KeyA') }),
	'rider-stance-crouch': pose('down on one knee', FRONT, { steps: hold('KeyC') }),
	'rider-stance-jump': pose('in the air', SIDE, {
		steps: [{ frame: SHOT - 4, press: ['Space'] }],
		frame: SHOT + 6
	}),
	'rider-stance-carry': {
		// Stood over the first of the mines at the start (core/earth/mines), picked up.
		...pose('one-handed as before, a mine in the other', 'pilot,3,~-120,-4,1', {
			query: `${TOWN}&shotmines=on&shotpilot=-292.8:0:1.9:90`,
			steps: [
				{ frame: 4, down: ['KeyF'] },
				{ frame: 6, up: ['KeyF'] }
			]
		}),
		frameMs: 50
	},
	'rider-stance-over': pose('lowered again, a second and a half on', null, { frame: SHOT + 50 })
} satisfies Record<string, Scenario>;
