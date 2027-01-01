/**
 * `?shottrooper=<m>` (#3425, capture and test only; `sim`): the pilot on foot on
 * the road before a yard of the Earth town, looking over its grass, and a Shock
 * Trooper that far off under it that has just felt them run. Standard on Earth (`#3745`); `?bigger=off` turns it off.
 * Under 10, it is on its feet that far in front of them, out on the open sand, and has seen
 * them: about to take hold of them (#4073). Its grab goes on from there as in play.
 */
import { SIDEWALK } from '../city/layout';
import { placePilot } from '../onfoot/placePilot';
import type { Run, RunRules } from '../run';
import { TROOPER, trooperAt } from './trooper';
import { trooperSoft } from './trooperGround';

export interface TrooperStage {
	readonly kind: 'trooper';
	readonly off: number;
}

export const isTrooperOff = (n: unknown): n is number =>
	typeof n === 'number' && Number.isFinite(n) && ((n >= 20 && n <= 80) || (n >= 3 && n <= 10));

export function pickShotTrooper(search: string): TrooperStage | null {
	const off = Number(new URLSearchParams(search).get('shottrooper') ?? NaN);
	return isTrooperOff(off) ? { kind: 'trooper', off } : null;
}

/** `run` staged so; the same run where there are no Shock Troopers. */
export function trooperPose(run: Run, rules: RunRules, { off }: TrooperStage): Run {
	const kit = rules.scouts;
	if (!kit?.troopers) return run;
	if (off <= 10) return upClose(run, rules, off);
	const { layout, world } = kit.world;
	const soft = trooperSoft({ layout, world });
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

/** The pilot on the sand south of the town, and one on its feet `off` m in front of them. */
function upClose(run: Run, rules: RunRules, off: number): Run {
	const p = { x: 0, y: 0, z: 420 };
	const s = trooperAt(rules.scouts!.world, { x: p.x, z: p.z + off }, Math.PI, 1);
	const up = { phase: 'up' as const, sunk: 0, sunkBefore: 0, restMs: 60_000 };
	const alert = { ...s.alert, state: 'spotted' as const, sees: true, at: p };
	const one = { ...s, alert, trooper: { ...s.trooper!, ...up } };
	return { ...placePilot(run, rules, p, 0), scouts: [one] };
}
