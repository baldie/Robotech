// What the tests of the Invid in the air share (#4364): a jet up over its town with just the
// Invid a test wants under it, a pilot that flies it somewhere, and what came of it.
import { STEP_MS } from '../loop';
import { rotateVector, type Vec3 } from '../math';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { hands } from '../players/hands.checks';
import { flying, inAir, jetOf, LEVEL, rulesOf, toward } from './alphaFlight.checks';
import { enforcerAt } from './enforcer';
import { RIDE, STILL } from './invidWaves.checks';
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
	...(one.royal
		? {}
		: { wing: { phase: 'hunt', ms: 0, v: { x: 0, y: 0, z: 0 }, feelsMs: 0, restMs: 0 } })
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
		const { x, z } = run.craft.position;
		const nose = rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 });
		const a = Math.atan2(nose.x, nose.z) + way * 1.3;
		// Up and down as it goes, about as high as it was.
		const to = { x: x + Math.sin(a) * 200, y: 160 + way * 40, z: z + Math.cos(a) * 200 };
		return { stick: { ...toward(run, to), throttle } };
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
const HIVE = rules.hive?.at ?? { x: 0, z: 1e6 };
/** `to`, no lower than what stands there: the hive's dome, and the roofs. */
const clearOf = (at: Spot, to: Vec3): Vec3 => {
	const near = plan(at, HIVE) < 300 || plan(to, HIVE) < 120;
	return { ...to, y: Math.max(to.y, near ? 120 : 45) };
};
/** In at one of them, its gun and its salvoes on it, and hard away again, jinking: a fair pilot. Made anew for each flight. */
export function fighting(): Pilot {
	let away = false;
	let since = 0;
	let goal: number | null = null;
	return (run, t) => {
		const at = run.craft.position;
		const all = ups(run).filter((s) => !s.hive);
		if (!all.length) return straight()(run, t);
		const nose = rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 });
		const worth = (s: Scout) => {
			const far = gap(s.position, at);
			const on = ((s.position.x - at.x) * nose.x + (s.position.z - at.z) * nose.z) / far;
			return far * (1.6 - on) + (s.royal && all.length > 2 ? 400 : 0);
		};
		const pick = all.find((s) => s.id === goal) ?? [...all].sort((a, b) => worth(a) - worth(b))[0]!;
		goal = pick.id;
		since++;
		if (!away && (gap(pick.position, at) < 80 || since > 480)) [away, since] = [true, 0];
		if (away && since > 150) [away, since, goal] = [false, 0, null];
		if (!away) {
			const to = { ...pick.position, y: pick.position.y + (pick.royal ? 4 : 1.5) };
			return {
				stick: { ...toward(run, clearOf(at, to)), throttle: 0.25 },
				fire: () => true,
				missile: () => t % 20 === 0
			};
		}
		const round = Math.floor(t / 70) % 2 ? 1.1 : -0.7;
		const a = Math.atan2(nose.x, nose.z) + round;
		const to = { x: at.x + Math.sin(a) * 300, y: 200 + round * 60, z: at.z + Math.cos(a) * 300 };
		const edge = Math.hypot(at.x, at.z) > 900;
		return {
			stick: { ...toward(run, clearOf(at, edge ? { x: 0, y: 200, z: 0 } : to)), throttle: 0.9 }
		};
	};
}
/** Never nearer any of them than `keep` (m): away till it has room, round, its salvoes on them, and away. */
export function keepingOff(keep: number): Pilot {
	let away = false;
	return (run, t) => {
		const at = run.craft.position;
		const all = ups(run).filter((s) => !s.hive);
		const [near] = [...all].sort((a, b) => gap(a.position, at) - gap(b.position, at));
		if (!near) return straight()(run, t);
		const far = gap(near.position, at);
		if (far < keep) away = true;
		else if (far > keep + 250) away = false;
		const edge = Math.hypot(at.x, at.z) > 1900 ? 1.9 : 0;
		const a = Math.atan2(at.x - near.position.x, at.z - near.position.z) + edge;
		const to = away
			? { x: at.x + Math.sin(a) * 400, y: 220, z: at.z + Math.cos(a) * 400 }
			: { ...near.position, y: Math.max(near.position.y, 120) };
		return {
			stick: { ...toward(run, to), throttle: away ? 1 : 0.4 },
			fire: () => true,
			missile: () => t % 20 === 0
		};
	};
}
/** The jet whole again after every step, for what is not about losing it. */
export const mended = ({ run }: RunStep): Run => {
	const jet = jetOf(run);
	if (!jet || !jet.harm) return run;
	return { ...run, alphaHangar: { ...run.alphaHangar!, jet: { ...jet, harm: 0 } } };
};

/** `run` on its own for `seconds` by `r`: everything about the Invid, twice a second. */
export const told = (
	r: RunRules,
	run: Run,
	seconds: number,
	hand = (t: number) => (t % 500 < 200 ? RIDE : STILL)
) => {
	const out: string[] = [];
	for (let t = 0; t < seconds * 60; t++) {
		({ run } = stepRun(run, hand(t), r));
		if (t % 30 === 0) out.push(JSON.stringify([run.scouts, run.discs, run.swarm]));
	}
	return out;
};
/** The same rules, with nothing in them that could send anybody up. */
export const grounded = (r: RunRules): RunRules => {
	const { air: _, ...rest } = r.alphaHangar!;
	void _;
	return { ...r, alphaHangar: rest as NonNullable<RunRules['alphaHangar']> };
};
