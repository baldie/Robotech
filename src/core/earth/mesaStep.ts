/**
 * The mesa in `stepRun` (#2905; the place is ./mesa): whoever rides through its
 * tunnel comes out by the town, and once they are out the rocks come down and
 * shut it, for good. `stepRun` calls these; the order is its own.
 *
 * The rocks wait for the Cyclone too, so nobody who walks out for a look loses
 * it: they fall a few seconds after the player and every Cyclone that still
 * runs are out, and never on anyone. Later the Invid brings them down (#2914).
 */
import type { MovedCar } from '../drive';
import type { RunRules, RunStep } from '../run';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { WorldBox } from '../world/world';
import {
	atYard,
	FALL_MS,
	inMesa,
	MESA_AT,
	passage,
	ROCKFALL,
	SUNK,
	TUNNEL,
	tunnelAt,
	type Spot
} from './mesa';
import { turnedDrive, turnedPilot } from './storm';

/** The way in this run. */
export interface MesaRun {
	/** How long everyone has been out of it (ms). */
	readonly outMs: number;
	/** The run's clock as the rocks came loose; null while it stands open. */
	readonly shutAt: number | null;
}

/** The mesa's rules, on Earth alone. */
export interface MesaRules {
	/** Its own code, as `drive`'s is: only a run on Earth loads it. */
	readonly code: typeof MESA_CODE;
	/** Whether a run starts with it open: in the yard. */
	readonly open: boolean;
	/** Stands the rocks where a run has them. */
	readonly stand: (mesa: MesaRun | undefined) => void;
}

/** Long down already, where a run starts in the town. */
const LONG_AGO = -FALL_MS;
const mesaShut = (): MesaRun => ({ outMs: 0, shutAt: LONG_AGO });
const mesaAtStart = ({ open }: MesaRules): MesaRun =>
	open ? { outMs: 0, shutAt: null } : mesaShut();

/** Whether (x, z) is out of the tunnel, by the town, and clear of the rocks. */
function isOut({ x, z }: { readonly x: number; readonly z: number }): boolean {
	if (atYard(x, z) || tunnelAt(x, z)) return false;
	const p = inMesa('town', x, z);
	return p.x > ROCKFALL.clear || Math.abs(p.z) > ROCKFALL.clear;
}

/** How far either way from where the one gives way to the other its bend runs (m, its own x). */
const BEND = TUNNEL.line[2].x - TUNNEL.swap;

/**
 * What stands parked in the bend, moved with whoever walks through (#3122): to
 * them it is one tunnel, and getting off can set them down past the line their
 * Cyclone is short of. It is asked how far the car is from the line, not from
 * them, so walking back always brings it back. Not a car somebody else is in.
 */
function withParked(cars: readonly MovedCar[], from: Spot, to: Spot): readonly MovedCar[] {
	const side = tunnelAt(from.x, from.z);
	const goes = (c: MovedCar) =>
		c.drivenBy === undefined &&
		tunnelAt(c.x, c.z) === side &&
		Math.abs(inMesa(side!, c.x, c.z).x - TUNNEL.swap) <= BEND;
	if (!cars.some(goes)) return cars;
	const [dx, dz] = [to.x - from.x, to.z - from.z];
	return cars.map((c) => (goes(c) ? { ...c, x: c.x + dx, z: c.z + dz } : c));
}

/** Moves the player, and what they ride or have left there, from one mesa's bend to the other's. */
function passed(step: RunStep): RunStep {
	const { foot, drive, cars } = step.run;
	if (!foot) return step;
	const at = drive ?? foot.position;
	const to = passage(at);
	if (!to) return step;
	// Exactly as they were, but there: a storm's turn, of nothing.
	const turn = { ...to, yaw: 0 };
	const pilot = turnedPilot(foot, turn);
	return {
		...step,
		storm: turn,
		run: {
			...step.run,
			foot: pilot,
			footBefore: pilot,
			...(drive ? { drive: turnedDrive(drive, turn) } : {}),
			// A rider has theirs: any other there is left to whoever got off it.
			...(!drive && cars ? { cars: withParked(cars, at, to) } : {})
		}
	};
}

function mesaStep(was: RunStep, rules: RunRules): RunStep {
	const { mesa } = was.run;
	if (!mesa || mesa.shutAt !== null || was.run.death.mia) return was;
	const step = passed(was);
	const { run } = step;
	const at = run.drive ?? run.foot?.position;
	if (!at) return step;
	const left = (c: MovedCar) => {
		const car = rules.drive?.cars[c.id];
		return !!car && !!rules.drive!.tuning.classes[car.cls].bike && !c.dead && !c.blown && !isOut(c);
	};
	const out = isOut(at) && !run.cars?.some((c) => c.id !== run.drive?.id && left(c));
	const outMs = out ? mesa.outMs + STEP_MS : 0;
	if (outMs < ROCKFALL.waitMs)
		return outMs === mesa.outMs ? step : { ...step, run: { ...run, mesa: { ...mesa, outMs } } };
	const mouth: Vec3 = { ...MESA_AT.town, y: 3 };
	return { ...step, rocks: mouth, run: { ...run, mesa: { outMs, shutAt: run.clock } } };
}

/**
 * Stands the rocks of a world where a run has them: solid from the moment they
 * come loose (nobody is under them), under the ground till then. Boxes are moved
 * in place, as a fallen house's are (core/city/ruin `sinkBoxes`): runs share a world.
 */
export function standRocks(boxes: readonly WorldBox[]): MesaRules['stand'] {
	const rocks = boxes.flatMap(({ box, rock }) =>
		rock ? [{ box: box as { center: Vec3 }, y: box.half.y - SUNK, deep: box.half.y * 2 + 5 }] : []
	);
	return (mesa) => {
		for (const { box, y, deep } of rocks) {
			const at = mesa?.shutAt === null ? y - deep : y;
			if (box.center.y !== at) box.center = { ...box.center, y: at };
		}
	};
}

/** What `RunRules.mesa` brings with it, for `stepRun`. */
export const MESA_CODE = { mesaAtStart, mesaShut, mesaStep } as const;
