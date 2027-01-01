// What the tests of the Invid in the air share (#4364): a jet up over its town with just the
// Invid a test wants under it, a pilot that flies it somewhere, and what came of it.
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { hands } from '../players/hands.checks';
import { flying, inAir, jetOf, LEVEL, rulesOf, toward } from './alphaFlight.checks';
import { enforcerAt } from './enforcer';
import { royalAt, type RoyalHue } from './royal';
import { scoutAt, scoutUp, type Scout } from './scout';
import type { Spot } from './openGround';
import { soldierAt } from './soldier';
import { trooperAt } from './trooper';

export const rules = rulesOf(5);
const world = rules.scouts!.world;
/** Flying, once: a run to start each test from. */
let ready: Run | null = null;
/** The jet in the air at `at`, going `yaw` (0: toward +z) at `speed`, with `scouts` about and nobody else. */
export function over(at: Vec3, scouts: readonly Scout[], yaw = 0, speed = 120): Run {
	ready ??= flying(rules);
	return { ...inAir(ready, at, yaw, speed), scouts };
}

export const scout = (id: number, { x, z }: Spot): Scout => scoutAt(world, { x, z }, 0, id);
/** One on its feet, out of the ground. */
export function trooper(id: number, { x, z }: Spot): Scout {
	const s = trooperAt(world, { x, z }, 0, id, true);
	return { ...s, trooper: { ...s.trooper!, phase: 'up', restMs: 60_000 } };
}
export const soldier = (id: number, { x, z }: Spot): Scout => soldierAt(world, { x, z }, 0, id);
export const enforcer = (id: number, { x, z }: Spot): Scout => enforcerAt(world, { x, z }, 0, id);
export const royal = (id: number, { x, z }: Spot, hue: RoyalHue = 'green'): Scout =>
	royalAt(world, { x, z }, 0, id, undefined, hue);
/** `one` already in the air and hunting, its middle at `at`. */
export const aloft = (one: Scout, at: Vec3): Scout => ({
	...one,
	position: at,
	before: { position: at, heading: one.heading },
	flight: { phase: 'air', ms: 0, to: at, vy: 0, legs: 1 },
	...(one.royal ? {} : { wing: { phase: 'hunt', v: { x: 0, y: 0, z: 0 } } })
});
/** `many` Scouts in rows on the sand south of town, from number 1. */
export const cloud = (many: number, at: Spot = { x: -40, z: -430 }): Scout[] =>
	Array.from({ length: many }, (_, k) =>
		scout(k + 1, { x: at.x + (k % 5) * 9, z: at.z + Math.floor(k / 5) * 9 })
	);

export const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const plan = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
export const ups = (run: Run): readonly Scout[] => (run.scouts ?? []).filter(scoutUp);
export const one = (run: Run, id: number): Scout => run.scouts!.find((s) => s.id === id)!;
export const harm = (run: Run): number => jetOf(run)?.harm ?? 0;
/** In the air: nothing under its feet. */
export const isUp = (s: Scout): boolean => s.flight?.phase === 'air';

type Pilot = (
	run: Run,
	t: number
) => Partial<RunInput> & { readonly stick?: Partial<typeof LEVEL> };
/** `run` on for `seconds`, or until `till`; `each` may stage what follows a step. */
export function go(
	run: Run,
	seconds: number,
	pilot: Pilot = () => ({}),
	each: (step: RunStep, t: number) => Run | void = () => {},
	till: (run: Run) => boolean = () => false,
	r: RunRules = rules
): Run {
	for (let t = 0; t < (seconds * 1000) / STEP_MS && !till(run); t++) {
		const { stick, ...more } = pilot(run, t);
		const step = stepRun(run, hands({ intent: () => ({ ...LEVEL, ...stick }), ...more }), r);
		run = each(step, t) ?? step.run;
	}
	return run;
}

/** Straight on and level: whoever flies like this is theirs. */
export const straight =
	(throttle = 0.5): Pilot =>
	(run) => {
		const { x, y, z } = run.craft.position;
		const was = run.craftBefore.position;
		const long = Math.hypot(x - was.x, z - was.z) || 1;
		const [dx, dz] = [(x - was.x) / long, (z - was.z) / long];
		return { stick: { ...toward(run, { x: x + dx * 400, y, z: z + dz * 400 }), throttle } };
	};
/** Hard round, one way and then the other. */
export const weaving =
	(throttle = 0.5, everyS = 1.6): Pilot =>
	(run, t) => {
		const way = Math.floor(t / (60 * everyS)) % 2 ? 1 : -1;
		const level = toward(run, { ...run.craft.position, y: run.craft.position.y });
		return { stick: { ...level, yaw: way, pitch: way * 0.5, throttle } };
	};
/** Round and round (`x`, `z`), `wide` from it and `high` up. */
export const circling =
	(wide: number, high: number, throttle = 0.5, { x, z }: Spot = { x: 0, z: 0 }): Pilot =>
	(run) => {
		const p = run.craft.position;
		const a = Math.atan2(p.x - x, p.z - z) + Math.min(0.9, 110 / wide);
		const to = { x: x + Math.sin(a) * wide, y: high, z: z + Math.cos(a) * wide };
		return { stick: { ...toward(run, to), throttle } };
	};
/** After the nearest of them, its gun on whenever its nose is, and a salvo whenever it is loaded. */
export const fighting: Pilot = (run, t) => {
	const at = run.craft.position;
	const [near] = [...ups(run)].sort((a, b) => gap(a.position, at) - gap(b.position, at));
	if (!near) return straight()(run, t);
	const to = { ...near.position, y: Math.max(near.position.y + 1.2, 12) };
	// Right on top of it, it goes on by and comes round again.
	const close = gap(near.position, at) < 60;
	const on = close ? { x: at.x * 0.4, y: 120, z: at.z * 0.4 } : to;
	return {
		stick: { ...toward(run, on), throttle: 0.45 },
		fire: () => true,
		missile: () => t % 30 === 0
	};
};
/** The jet whole again after every step, for what is not about losing it. */
export const mended = ({ run }: RunStep): Run => {
	const jet = jetOf(run);
	if (!jet || !jet.harm) return run;
	return { ...run, alphaHangar: { ...run.alphaHangar!, jet: { ...jet, harm: 0 } } };
};
