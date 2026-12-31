import type { Step } from '../../visual/capture.ts';
import { EARTH, type Scenario } from './common.ts';

export const order = 1734;

/** The armour's boots on the rider everywhere (#4277): each moment with the switch on, and `-off` as it is today. */
const RIDDEN = `${EARTH}&scout=off&shotdrive=whole`;
const BIKE = { x: -291.5, z: -1.5 };
const BESIDE = `${EARTH}&scout=off&shotpilot=${BIKE.x}:0:${BIKE.z + 1.1}:180`;
const go: Step = { frame: 5, down: ['ShiftLeft'] };
const FOLD: Step[] = [
	{ frame: 6, down: ['KeyX'] },
	{ frame: 9, up: ['KeyX'] }
];

const both = (
	name: string,
	about: string,
	query: string,
	frame: number,
	camera: string | null,
	steps: readonly Step[] = [],
	more: Partial<Scenario> = {}
): Record<string, Scenario> =>
	Object.fromEntries(
		(['', '-off'] as const).map((off) => [
			`cyclone-boots-${name}${off}`,
			{
				about: `The rider's boots${off ? ' as they are today' : ', the armour’s'}: ${about} (#4277)`,
				query: `${query}${off ? '' : '&boots=big'}`,
				steps: [...steps],
				frame,
				...(camera ? { camera } : { hud: true }),
				...more
			}
		])
	);
const change = (name: string, about: string, at: number) =>
	both(name, about, RIDDEN, 11 + Math.ceil(at * 45), 'pilot,3.6,~-115,-6,0.7', FOLD);

export default {
	...both('ride', 'riding, as the player sees it', RIDDEN, 45, null, [go]),
	...both('side', 'riding, from the side', RIDDEN, 45, 'pilot,4,~90,-6,0.7', [go]),
	...both(
		'lean',
		'full lean, from ahead and low',
		`${EARTH}&at=edge&scout=off&shotdrive=whole`,
		98,
		'pilot,4,~-110,-14',
		[go, { frame: 75, down: ['KeyD'] }]
	),
	...both('stop', 'stopped, a boot down', RIDDEN, 24, 'pilot,4,~125,-8,0.7'),
	...both('on', 'getting on', BESIDE, 33, `${BIKE.x}:0.9:${BIKE.z},3.4,40,-8`, [
		{ frame: 20, down: ['KeyF'] },
		{ frame: 21, up: ['KeyF'] }
	]),
	...change('change-1', 'the right shin locks on, 12% of the way', 0.12),
	...change('change-2', 'the left shin locks on, 22% of the way', 0.22),
	...change('armour', 'in the armour', 1.2),
	...both('foot', 'on foot beside the bike', BESIDE, 16, 'pilot,3.6,~75,-8,0.8'),
	...both('run', 'running', `${EARTH}&scout=off`, 45, 'pilot,3.6,~60,-6,0.8', [
		{ frame: 10, down: ['KeyW'] }
	]),
	...both(
		'slide',
		'the slide off it at speed',
		RIDDEN.replace('&scout', '&saddlegun=off&scout'),
		24,
		'pilot,4,~140,-12,-0.2',
		[
			{ frame: 3, down: ['ShiftLeft'] },
			{ frame: 18, press: ['KeyF'] },
			{ frame: 19, up: ['ShiftLeft'] }
		],
		{ frameMs: 1000 / 15 }
	),
	...both('hurt', 'hurt, on the bike', `${RIDDEN}&shothurt=0.67`, 24, 'pilot,2.6,~60,-12,0.6')
} satisfies Record<string, Scenario>;
