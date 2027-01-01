import type { Step } from '../../visual/capture.ts';
import type { Scenario } from './common.ts';

export const order = 4347;

/**
 * The feet planted as it changes between Guardian and Battloid on the street (#4347), half
 * way, from an eye that stands still just over the street. 0.1 s a frame: `--frames 8 --every 3 --at 39`
 * is the whole change up. `--query newveritech=off` is the old Veritech (#4342).
 */
const STREET = 'biome=city&cityseed=7&intro=0&at=guardianstreet&death=off';
/** Where `guardianstreet` stands it in city 7, down +x: the eye under a metre over the street, looking up at it. */
const SPOT = '-860:4.5:32.11';
const FRONT = `${SPOT},19,-90,11.5,0`;
const SIDE = `${SPOT},19,0,11.5,0`;

const UP: Step[] = [
	{ frame: 15, down: ['KeyX'] },
	{ frame: 21, up: ['KeyX'] }
];
/** Stood up, then back down to Guardian. */
const DOWN: Step[] = [...UP, { frame: 52, press: ['KeyX'] }];

const shot = (
	about: string,
	steps: Step[],
	frame: number,
	camera: string,
	more = ''
): Scenario => ({
	about: `${about} (#4347)`,
	query: STREET + more,
	frameMs: 100,
	steps,
	frame,
	camera
});

export default {
	'planted-feet-up': shot('Guardian up to Battloid, from in front', UP, 28, FRONT),
	'planted-feet-up-side': shot('Guardian up to Battloid, from its side', UP, 28, SIDE),
	'planted-feet-down': shot('Battloid down to Guardian, from in front', DOWN, 59, FRONT),
	'planted-feet-down-side': shot('Battloid down to Guardian, from its side', DOWN, 59, SIDE),
	'mp-planted-feet-up': shot(
		'Another player’s Guardian up to Battloid beside yours',
		UP,
		28,
		`${SPOT},32,-90,6.5,0`,
		'&mpghosts=1&mpghostpark=on'
	)
} satisfies Record<string, Scenario>;
