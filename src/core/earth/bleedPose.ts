/**
 * `?shotbleed=<x>:<z>:<yaw>` (#3236, capture and test only; `sim`): the Earth town's
 * Scouts one just badly hurt there, facing `yaw` degrees and going on its rounds, and
 * one just killed beside it.
 */
import type { Run, RunRules } from '../run';
import { scoutAt } from './scout';

export interface BleedStage {
	readonly kind: 'bleed';
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
}

export function pickShotBleed(search: string): BleedStage | null {
	const [x, z, yaw, more] = (new URLSearchParams(search).get('shotbleed') ?? '')
		.split(':')
		.map((v) => (v.trim() ? Number(v) : NaN));
	const all = [x, z, yaw].every((v) => Number.isFinite(v)) && more === undefined;
	return all && search === null ? { kind: 'bleed', x: x!, z: z!, yaw: yaw! } : null;
}

/** How far to the hurt one's right the dead one lies, m. */
const BESIDE = 9;

/** `run` with its Scouts those two; the same run where there are none. */
export function bleedPose(run: Run, rules: RunRules, { x, z, yaw }: BleedStage): Run {
	const world = rules.scouts?.world;
	if (!world) return run;
	const heading = (yaw * Math.PI) / 180;
	const hurt = scoutAt(world, { x, z }, heading, 1);
	const beside = { x: x + Math.cos(heading) * BESIDE, z: z - Math.sin(heading) * BESIDE };
	const dead = scoutAt(world, beside, heading, 2);
	const { max } = hurt.health;
	return {
		...run,
		scouts: [
			{ ...hurt, health: { max, left: max / 2 } },
			{ ...dead, health: { max, left: 0 } }
		]
	};
}
