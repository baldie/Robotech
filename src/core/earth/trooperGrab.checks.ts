// A Shock Trooper up close to somebody on foot, for the tests of its grab (#4073).
import { expect } from 'vitest';
import { createAlert } from '../guide/alert';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { STAND_STILL } from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { scoutAt, type Scout } from './scout';
import { at, dataOf, townOf } from './scout.checks';
import { ROYAL, royalAt } from './royal';
import { SOLDIER, soldierAt } from './soldier';
import { trooperAt } from './trooper';

const OPEN = '&saddlegun=off';
const { sim, world, ground } = townOf(5, OPEN);
export const grabRules: RunRules = buildCityRules(dataOf(5, OPEN), code, { sim });
/** Out on the open sand. */
export const SAND = at(0, 420);
export const STILL = hands();
/** The Use pressed and let go, as a device says it: the edge, and the button up again. */
export const press = hands({ exit: () => true, exitDown: () => false, exitUp: () => true });
/** ...and kept down: the edge in the first step alone. */
export const holding = (first: boolean) => hands({ exit: () => first, exitDown: () => true });
export const running = hands({ foot: () => ({ ...STAND_STILL, forward: 1, sprint: true }) });

/** A Shock Trooper out of the ground, and staying up. */
const upNow = (s: Scout): Scout => ({
	...s,
	trooper: { ...s.trooper!, phase: 'up', sunk: 0, sunkBefore: 0, restMs: 60_000 }
});

/** One on its feet at `z` m north of `SAND`, looking at somebody it has seen there. */
export function upClose(z: number, id = 50, seen = SAND): Scout {
	const one = trooperAt(world, { x: 0, z: SAND.z + z }, Math.PI, id);
	return { ...upNow(one), alert: { ...one.alert, state: 'spotted', sees: true, at: seen } };
}
/** The pilot on the sand, facing `yaw` (0: at it), and one `z` m in front of them. */
export function facing(z: number, yaw = 0, rules = grabRules): Run {
	const begun = startRun(rules, { from: 'deck', speed: 0, stages: [], draw: 3 });
	return { ...placePilot(begun, rules, SAND, yaw), scouts: [upClose(z)] };
}

export const grabOf = (run: Run) => run.scouts?.find((s) => s.trooper?.grab)?.trooper?.grab;
export const howOf = (run: Run) => run.foot?.tossed?.how;

/** Steps until `until`, or `seconds` are up; `input` by the step. */
export function play(
	run: Run,
	seconds: number,
	input: (t: number, run: Run) => RunInput = () => STILL,
	until: (run: Run) => boolean = () => false,
	rules = grabRules
): { run: Run; steps: RunStep[] } {
	const steps: RunStep[] = [];
	for (let t = 0; t < seconds * 60 && !until(run); t++) {
		const step = stepRun(run, input(t, run), rules);
		steps.push(step);
		run = step.run;
	}
	return { run, steps };
}
/** Somebody just taken hold of, facing `yaw`. */
export function taken(yaw = 0): Run {
	const { run } = play(
		facing(4, yaw),
		4,
		() => STILL,
		(r) => howOf(r) === 'held'
	);
	expect(howOf(run), 'taken hold of').toBe('held');
	return run;
}

/**
 * Somebody beside a mobile home (#4220), one in front of them that will throw them over its low
 * eave, and with `watched` a Scout that sees them from 25 m off.
 */
export function byLowEave(watched = false): { run: Run; house: number } {
	const house = sim.layout.buildings.findIndex((b) => b.prefab?.id === 'mobile-b');
	const { x1, z0, z1 } = sim.layout.buildings[house]!.lot;
	const [x, z] = [x1 + 1.5, (z0 + z1) / 2];
	const pilot = at(x, z, ground.height(x, z));
	// Along the side of it, and a little in over the lot.
	const heading = -0.15 * Math.PI;
	const seen = (s: Scout): Scout => ({
		...s,
		alert: { ...s.alert, state: 'spotted', sees: true, at: pilot }
	});
	const by = { x: x - Math.sin(heading) * 4, z: z - Math.cos(heading) * 4 };
	const one = trooperAt(world, by, heading, 50);
	const scouts = [seen(upNow(one))];
	if (watched) {
		const off = ground.free({ x: x + 25, z });
		scouts.push(seen(scoutAt(world, off, Math.atan2(x - off.x, z - off.z), 51)));
	}
	const begun = startRun(grabRules, { from: 'deck', speed: 0, stages: [], draw: 3 });
	return { run: { ...placePilot(begun, grabRules, pilot, heading + Math.PI), scouts }, house };
}

/**
 * `run` with one that leads them (#4260) 25 m off, its arm about to come down on an order to
 * go where it sees the player, and one more `dx`, `dz` from the player, its back to them.
 */
export function pointedOut(
	run: Run,
	by: 'soldier' | 'royalCommand',
	told: 'scout' | 'shockTrooper',
	[dx, dz]: readonly [number, number]
): Run {
	const { position } = run.foot!;
	const { x, z } = position;
	const from = ground.free({ x: x + 25, z });
	const yaw = Math.atan2(x - from.x, z - from.z);
	const alert = { ...createAlert(), state: 'spotted', sees: true, at: position } as const;
	const point = (ms: number) => ({ phase: 'raise', ms, at: position }) as const;
	const soldier = soldierAt(world, from, yaw, 52);
	const royal = royalAt(world, from, yaw, 52);
	const leads: Scout =
		by === 'soldier'
			? { ...soldier, alert, soldier: { ...soldier.soldier!, point: point(SOLDIER.point.raiseMs) } }
			: { ...royal, alert, royal: { ...royal.royal!, point: point(ROYAL.point.raiseMs) } };
	const off = ground.free({ x: x + dx, z: z + dz });
	const away = Math.atan2(off.x - x, off.z - z);
	const hears =
		told === 'scout' ? scoutAt(world, off, away, 53) : upNow(trooperAt(world, off, away, 53));
	return { ...run, scouts: [...run.scouts!, leads, hears] };
}
