import { EARTH, type Scenario } from './common.ts';

export const order = 1516.6;

const down = (building: number, camera: string, about: string): Scenario => ({
	about: `${about} (#4410): nothing that stood in it is left in the rubble`,
	query: `${EARTH}&shotruin=${building}:rubble`,
	// 200 ms frames: half a minute on, its dust settled.
	frameMs: 200,
	frame: 150,
	camera
});

export default {
	'earth-ruin-props-warehouse': down(
		64,
		'-282:1.5:-152.7,4,180,-35',
		'A wrecked warehouse of the Earth town come down'
	),
	'earth-ruin-props-shop': down(
		71,
		'-191.2:1:-189,4,0,-35',
		'A wrecked shop of the Earth town come down'
	)
} satisfies Record<string, Scenario>;
