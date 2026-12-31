/**
 * `?shotbunch=<n>` (#3417, capture and test only; `sim`): on the Cyclone, stopped on the
 * Earth town's main street with a full tank and three canisters on the belt (#3436),
 * `n` Scouts bunched ahead and coming, and a canister lying in their way.
 * Transform, then the missiles, is a salvo into them. `?shotbunch=claw` (#4093): riding
 * along it, and one of them claws them off. `?shotbunch=claw:<deg>` (#4082): stood there on
 * foot instead, and it that far round to their right.
 */
import type { Run, RunRules } from '../run';
import { drop } from '../hand/hand';
import { placePilot } from '../onfoot/placePilot';
import { BELT } from './pickups';
import { SCOUT, scoutAt, type Scout } from './scout';
import { TRUCK } from './trucks';

export interface BunchStage {
	readonly kind: 'bunch';
	readonly count: number;
	/** Optional Earth truck upgrade level (0..3, #3439): sets tank size and blaster/gun/missiles levels for shots. */
	readonly level?: number;
	/** `?shotbunch=claw` (#4093): riding along instead, and one beside the way whose claw is about to land. */
	readonly claw?: true;
	/** `?shotbunch=claw:<deg>` (#4082): on foot, the Scout so many degrees round to the right of the way they face. */
	readonly afoot?: number;
}

/** The most it stages: the biggest wave's (./waveCounts). */
export const BUNCH_MOST = 16;
/** Where the Cyclone is, looking down the street; how far off the first of them, how far between them, and how many abreast. */
const AT = { x: -40, z: 0, yaw: Math.PI / 2 } as const;
const BUNCH = { off: 78, apart: 4, abreast: 3 } as const;

/** The canister, so far down the street and across it. */
const LYING = { off: 75.2, across: -4.3 } as const;

/** How far off somebody on foot the Scout is (m). */
const AFOOT = 2.4;

/** `claw`: how fast they ride (m/s), and how far on and to the left the Scout is, its claw this many ms from landing. */
const CLAW = { speed: 16, ahead: 1.6, side: 2.4, inMs: 90 } as const;

/** A Scout there, its claw coming down on whoever rides by. */
function swiping(
	world: Parameters<typeof scoutAt>[0],
	spot: { x: number; z: number },
	heading = Math.PI,
	at = { x: spot.x, y: 0, z: 0 },
	claw: Scout['claw'] = { phase: 'swipe', ms: SCOUT.claw.swipeMs - CLAW.inMs }
): Scout {
	const s = scoutAt(world, spot, heading, 1);
	return {
		...s,
		alert: { ...s.alert, state: 'spotted', sees: true, at, unseenMs: 0 },
		claw
	};
}

/** Whether `n` is a bunch that can be staged. */
export const isBunch = (n: unknown): n is number =>
	Number.isInteger(n) && (n as number) > 0 && (n as number) <= BUNCH_MOST;

/** Whether `n` is a valid truck upgrade level (0..3, #3439). */
export const isBunchLevel = (n: unknown): n is number =>
	Number.isInteger(n) && (n as number) >= 0 && (n as number) < TRUCK.sizes.length;

/** Whether `n` is a way round (degrees) a Scout can be staged at. */
export const isAfoot = (n: unknown): n is number =>
	Number.isInteger(n) && Math.abs(n as number) <= 180;

export function pickShotBunch(search: string): BunchStage | null {
	const raw = new URLSearchParams(search).get('shotbunch');
	if (!raw) return null;
	if (raw === 'claw') return { kind: 'bunch', count: 1, claw: true };
	const [c, lv] = raw.split(':');
	if (c === 'claw')
		return isAfoot(Number(lv)) ? { kind: 'bunch', count: 1, claw: true, afoot: Number(lv) } : null;
	const count = Number(c ?? NaN);
	if (!isBunch(count)) return null;
	if (lv === undefined) return { kind: 'bunch', count };
	const level = Number(lv);
	return isBunchLevel(level) ? { kind: 'bunch', count, level } : null;
}

/** `run` with the rider stood on foot in the street, a claw about to land from `deg` round to their right. */
function clawedAfoot(run: Run, rules: RunRules, deg: number): Run {
	const world = rules.scouts?.world;
	if (!world) return run;
	const { x, z, yaw } = AT;
	const way = yaw + (deg * Math.PI) / 180;
	const spot = { x: x + Math.sin(way) * AFOOT, z: z + Math.cos(way) * AFOOT };
	// From the top of its swing: the page has the rider's model in by the time it lands.
	const scout = swiping(world, spot, way + Math.PI, { x, y: 0, z }, { phase: 'raise', ms: 0 });
	return { ...placePilot(run, rules, { x, y: 0, z }, yaw), scouts: [scout] };
}

/** `run` staged so; the same run where there are no Scouts, or no Cyclone. */
export function bunchPose(
	run: Run,
	rules: RunRules,
	{ count, level, claw, afoot }: BunchStage
): Run {
	if (afoot !== undefined) return clawedAfoot(run, rules, afoot);
	const world = rules.scouts?.world;
	const kit = rules.drive;
	const car = kit?.cars.find((c) => c.id === kit.standing?.[0]?.id);
	if (!world || !kit || !car || !run.foot || !rules.foot) return run;
	const { x, z, yaw } = AT;
	const boarded = kit.code.boardCar({ car, runs: true }, run.cars, kit.tuning);
	const along = claw ? { vx: CLAW.speed, vz: 0 } : {};
	const drive = { ...boarded, x, y: 0, z, heading: yaw, ...along };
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
		if (claw) return swiping(world, { x: x + CLAW.ahead, z: z + CLAW.side });
		return scoutAt(world, spot, yaw + Math.PI, k + 1);
	});
	const maxTank = level ? (TRUCK.sizes[level] ?? run.tank?.max ?? 10) : run.tank?.max;
	const tank = run.tank && { ...run.tank, level: maxTank!, max: maxTank! };
	const trucks =
		run.trucks && level
			? { ...run.trucks, levels: { blaster: level, gun: level, missiles: level } }
			: run.trucks;
	const at = { x: x + LYING.off, y: 0, z: z + LYING.across };
	return {
		...run,
		foot,
		footBefore: foot,
		drive,
		scouts,
		...(tank ? { tank } : {}),
		...(trucks ? { trucks } : {}),
		...(run.cells ? { cells: { ...run.cells, belt: BELT, whole: BELT } } : {}),
		...(run.hand ? { hand: drop(run.hand, { kind: 'cell' }, at, 0.4, run.clock) } : {})
	};
}
