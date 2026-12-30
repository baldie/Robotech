/**
 * `?shottrooper=<m>` (#3425, capture and test only; `sim`): the pilot on foot on
 * the road before a yard of the Earth town, looking over its grass, and a Shock
 * Trooper that far off under it that has just felt them run. Standard on Earth (`#3745`); `?bigger=off` turns it off.
 */
import { SIDEWALK } from '../city/layout';
import { placePilot } from '../onfoot/placePilot';
import type { Run, RunRules } from '../run';
import { softGround } from './softGround';
import { TROOPER, trooperAt } from './trooper';

export interface TrooperStage {
	readonly kind: 'trooper';
	readonly off: number;
}

export const isTrooperOff = (n: unknown): n is number =>
	typeof n === 'number' && Number.isFinite(n) && n >= 20 && n <= 80;

export function pickShotTrooper(search: string): TrooperStage | null {
	const off = Number(new URLSearchParams(search).get('shottrooper') ?? NaN);
	return isTrooperOff(off) ? { kind: 'trooper', off } : null;
}

/** `run` staged so; the same run where there are no Shock Troopers. */
export function trooperPose(run: Run, rules: RunRules, { off }: TrooperStage): Run {
	const kit = rules.scouts;
	if (!kit?.troopers) return run;
	const { layout, world } = kit.world;
	const soft = softGround(layout, world);
	const [main] = layout.streets;
	const edge = main!.width / 2 + SIDEWALK - 1;
	// The first yard along the main street with an open lawn before them, and one to come from.
	for (let x = 0; x <= main!.to; x += 1)
		for (const [sx, side] of [
			[x, 1],
			[-x, 1],
			[x, -1],
			[-x, -1]
		] as const) {
			const p = { x: sx, y: 0, z: side * edge };
			const spot = { x: sx, z: side * (edge + TROOPER.spot.near + 2) };
			// Off to one side, so its ridge crosses the lawn before them.
			const from = [0.45, -0.45, 0.2, -0.2, 0]
				.map((a) => ({ x: sx + Math.sin(a) * off, z: side * (edge + Math.cos(a) * off) }))
				.find((q) => soft.at(q, 1));
			if (
				!soft.along({ x: sx, z: side * (edge + 3) }, spot, 1) ||
				!soft.at(spot, TROOPER.room) ||
				!from
			)
				continue;
			const yaw = side > 0 ? 0 : Math.PI;
			const one = trooperAt(kit.world, from, yaw + Math.PI, 1);
			const alert = { ...one.alert, state: 'heard' as const, at: p };
			return { ...placePilot(run, rules, p, yaw), scouts: [{ ...one, alert }] };
		}
	return run;
}
