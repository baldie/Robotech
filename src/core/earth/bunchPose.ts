/**
 * `?shotbunch=<n>` (#3417, capture and test only; `sim`): on the Cyclone, stopped on the
 * Earth town's main street with a full tank and three canisters on the belt (#3436),
 * `n` Scouts bunched ahead and coming, and a canister lying in their way.
 * Transform, then the missiles, is a salvo into them.
 */
import type { Run, RunRules } from '../run';
import { drop } from '../hand/hand';
import { BELT } from './pickups';
import { scoutAt } from './scout';

export interface BunchStage {
	readonly kind: 'bunch';
	readonly count: number;
}

/** The most it stages: the biggest wave's (./waveCounts). */
export const BUNCH_MOST = 16;
/** Where the Cyclone is, looking down the street; how far off the first of them, how far between them, and how many abreast. */
const AT = { x: -40, z: 0, yaw: Math.PI / 2 } as const;
const BUNCH = { off: 78, apart: 4, abreast: 3 } as const;

/** The canister, so far down the street and across it. */
const LYING = { off: 75.2, across: -4.3 } as const;

/** Whether `n` is a bunch that can be staged. */
export const isBunch = (n: unknown): n is number =>
	Number.isInteger(n) && (n as number) > 0 && (n as number) <= BUNCH_MOST;

export function pickShotBunch(search: string): BunchStage | null {
	const count = Number(new URLSearchParams(search).get('shotbunch') ?? NaN);
	return isBunch(count) ? { kind: 'bunch', count } : null;
}

/** `run` staged so; the same run where there are no Scouts, or no Cyclone. */
export function bunchPose(run: Run, rules: RunRules, { count }: BunchStage): Run {
	const world = rules.scouts?.world;
	const kit = rules.drive;
	const car = kit?.cars.find((c) => c.id === kit.standing?.[0]?.id);
	if (!world || !kit || !car || !run.foot || !rules.foot) return run;
	const { x, z, yaw } = AT;
	const boarded = kit.code.boardCar({ car, runs: true }, run.cars, kit.tuning);
	const drive = { ...boarded, x, y: 0, z, heading: yaw };
	const foot = kit.code.seatedPilot(
		{ ...run.foot, yaw, facing: yaw },
		drive,
		kit.code.STILL,
		rules.foot.tuning
	);
	const scouts = Array.from({ length: count }, (_, k) => {
		const across = (k % BUNCH.abreast) - (BUNCH.abreast - 1) / 2;
		const back = Math.floor(k / BUNCH.abreast);
		const spot = { x: x + BUNCH.off + back * BUNCH.apart, z: z + across * BUNCH.apart };
		return scoutAt(world, spot, yaw + Math.PI, k + 1);
	});
	const tank = run.tank && { ...run.tank, level: run.tank.max };
	const at = { x: x + LYING.off, y: 0, z: z + LYING.across };
	return {
		...run,
		foot,
		footBefore: foot,
		drive,
		scouts,
		...(tank ? { tank } : {}),
		...(run.cells ? { cells: { ...run.cells, belt: BELT, whole: BELT } } : {}),
		...(run.hand ? { hand: drop(run.hand, { kind: 'cell' }, at, 0.4, run.clock) } : {})
	};
}
