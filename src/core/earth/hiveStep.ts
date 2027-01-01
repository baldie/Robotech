/**
 * The hive's part of `stepRun` (#4365; the place is ./hive): its guards, the alarm, and
 * the waves that leave by its crown.
 *
 * - **The guards** are Invid like any other (./scout, ./trooper), with the same eyes and
 *   the same minds. What is theirs is where they go: their rounds are the crater's
 *   (`guardWorld`), they know nothing of an engine further off, and they give up on
 *   somebody who gets far enough away from it. They are `guest`s: no wave's, and worth nothing.
 * - **The alarm** is set off by an engine or a shot near by, or by an Invid seeing somebody
 *   there. Its guards are told where that was (Decision 0021): one more pulse (./feel), and
 *   never where whoever did it has gone since. It settles once nobody has been near for a while.
 * - **Its flowers** hide whoever is in them while it is calm, so well that no Invid sees them
 *   at all; the town's own only stop an attack (./flowers). Alarmed, they hide nobody.
 *
 * Engine-free, on the fixed tick, nothing random. Every number is a guess (taste:pacing).
 */
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Run, RunRules, RunStep } from '../run';
import type { Pulse } from './feel';
import { PATCH, type Patch } from './flowers';
import { fromHive, HIVE, type Hive } from './hive';
import type { Spot } from './openGround';
import { openGroundOf } from './openGround';
import { scoutAt, scoutUp, type Place, type Scout, type ScoutStep, type ScoutWorld } from './scout';
import { trooperAt } from './trooper';
import { trooperSoft } from './trooperGround';

/** The hive's rules, on Earth with `?alphahives=on` alone. */
export interface HiveRules {
	/** Its own code, as the trucks' is: only a run on Earth loads it. */
	readonly code: typeof HIVE_CODE;
	readonly at: Hive;
	/** The town as its guards know it: their rounds are the crater's. */
	readonly world: ScoutWorld;
}

const TURN = 2 * Math.PI;
const round = (hive: Spot, a: number, r: number): Spot => ({
	x: hive.x + Math.sin(a) * r,
	z: hive.z + Math.cos(a) * r
});

/** How many places there are to a guard's round of the crater's floor. */
const POSTS = 12;
/** ...and how far out the one before each way in is (m). */
const BEFORE = HIVE.reach + 12;

/** `w`, as one that guards `hive` knows it: every place it has business at is by the crater. */
export function guardWorld(w: ScoutWorld, hive: Hive): ScoutWorld {
	const ground = openGroundOf(w.layout, w.world);
	const stands = (p: Spot) => {
		const free = ground.free(p);
		return Math.hypot(free.x - p.x, free.z - p.z) < 1e-6;
	};
	/** Looking out from the dome. */
	const post = (a: number, r: number): Place => ({
		...round(hive, a, r),
		look: round(hive, a, r + 9)
	});
	const ring = Array.from({ length: POSTS }, (_, k) =>
		post(hive.turn + ((k + 0.5) / POSTS) * TURN, HIVE.round)
	).filter(stands);
	const ways = hive.gaps.map((a) => post(a + 0.09, BEFORE)).filter(stands);
	const near = w.places.hiding.filter((p) => fromHive(hive, p) < HIVE.reach + 40);
	return { ...w, places: { rounds: [...ring, ...ways], hiding: [...near, ...ring, ...ways] } };
}

/** `run` with its hive calm and its guards about it, for a run that has just begun. */
function begun(run: Run, rules: RunRules): Run {
	const kit = rules.hive;
	if (!kit) return run;
	const calm: Run = { ...run, hive: run.hive ?? { alarm: null } };
	if (!rules.scouts || run.scouts?.some((s) => s.hive)) return calm;
	const from = Math.max(0, ...(run.scouts ?? []).map((s) => s.id)) + 1;
	const { rounds } = kit.world.places;
	if (!rounds.length) return calm;
	const { scouts, troopers } = HIVE.guards;
	const many = scouts + (rules.scouts.troopers ? troopers : 0);
	const guards = Array.from({ length: many }, (_, k): Scout => {
		const p = rounds[Math.floor(((k + 0.5) / many) * Math.min(rounds.length, POSTS))]!;
		const heading = Math.atan2(p.look.x - p.x, p.look.z - p.z);
		const one =
			k < scouts
				? scoutAt(kit.world, p, heading, from + k)
				: // It lies in wait where the ground is soft enough, and stands about where it is not.
					trooperAt(kit.world, p, heading, from + k, !trooperSoft(kit.world).at(p, 2));
		return { ...one, guest: true, hive: true };
	});
	return { ...calm, scouts: [...(run.scouts ?? []), ...guards] };
}

/** Whether `p` is in among the flowers of `hive`'s, low enough down to be hidden by them. */
const amongIts = (flowers: readonly Patch[], p: Vec3, radius: number): boolean =>
	p.y < PATCH.tall[1] &&
	flowers.some((f) => f.kind === 'hive' && Math.hypot(f.x - p.x, f.z - p.z) < radius);

/** Whether the hive is calm and its flowers hide whoever is at `p`: no Invid sees them. */
function hides(run: Run, rules: RunRules, p: Vec3): boolean {
	const kit = rules.flowers;
	return (
		!!rules.hive &&
		!run.hive?.alarm &&
		!!kit?.shelter &&
		amongIts(kit.at, p, kit.tuning.shelterRadius)
	);
}

/** The Cyclones others ride (#2427), by the run's own record of them: an engine is an engine. */
function ridden(run: Run, rules: RunRules): Vec3[] {
	const kit = rules.drive;
	return (run.cars ?? []).flatMap((c) => {
		const cls = c.drivenBy !== undefined && kit?.cars.find((o) => o.id === c.id)?.cls;
		return cls && kit.tuning.classes[cls].bike && (c.speed ?? 0) > 0.5
			? [{ x: c.x, y: c.y, z: c.z }]
			: [];
	});
}

/**
 * The hive a step on, before the Invid move: set off by what is near it, or nearer to
 * settling. `players` is where everybody is, `pulses` the protoculture at work.
 */
function hiveStep(
	step: RunStep,
	pulses: readonly Pulse[],
	players: readonly Vec3[],
	rules: RunRules
): RunStep {
	const { run } = step;
	const kit = rules.hive;
	if (!kit || !run.hive) return step;
	const near = (p: Spot, by: number) => fromHive(kit.at, p) < by;
	// An engine or a shot: never a cracked cell, nor a plant of their own.
	const loud =
		pulses.find((p) => !p.loose && !p.rooted && near(p.at, HIVE.hears))?.at ??
		ridden(run, rules).find((p) => near(p, HIVE.hears));
	const seen = (run.scouts ?? []).find(
		({ health, alert }) =>
			health.left > 0 &&
			alert.state === 'spotted' &&
			alert.sees &&
			!!alert.at &&
			near(alert.at, HIVE.hears)
	)?.alert.at;
	const at = loud ?? seen;
	const was = run.hive.alarm;
	const tell = (alarm: NonNullable<Run['hive']>['alarm']): RunStep => ({
		...step,
		run: { ...run, hive: { alarm } }
	});
	if (at) return tell({ at: { x: at.x, y: at.y, z: at.z }, ms: 0, quietMs: 0 });
	if (!was) return step;
	const about = players.some((p) => near(p, HIVE.away));
	const quietMs = about ? 0 : was.quietMs + STEP_MS;
	return tell(quietMs >= HIVE.calmMs ? null : { ...was, ms: was.ms + STEP_MS, quietMs });
}

/** What guard `s` has to go on: only what is by the hive, and where it was set off. */
function guardPulses(run: Run, rules: RunRules, pulses: readonly Pulse[]): readonly Pulse[] {
	const hive = rules.hive!.at;
	const alarm = run.hive?.alarm;
	const near = pulses.filter((p) => fromHive(hive, p.at) < HIVE.hears);
	return alarm && alarm.ms < HIVE.callMs
		? [...near, { at: alarm.at, reach: HIVE.leash * 2, runs: true }]
		: near;
}

/** What a guard is told by a Soldier is nothing to it: it keeps to its hive. */
function untold(s: Scout): Scout {
	if (!s.told) return s;
	const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...s };
	delete out.told;
	return out;
}

/** Whether `p` is further from the hive than its guards go after anybody. */
const strays = (rules: RunRules, p: Spot) => fromHive(rules.hive!.at, p) > HIVE.leash;

/**
 * A guard with nobody anywhere near and nothing on its mind: it stands where it is, and
 * costs nothing. Null for any other, whose own mind steps it.
 */
function idles(s: Scout, run: Run, rules: RunRules, players: readonly Vec3[]): ScoutStep | null {
	if (!s.hive || !scoutUp(s) || run.hive?.alarm || s.alert.state !== 'unaware') return null;
	if (s.flight || s.knocked || s.claw || s.health.left < s.health.max) return null;
	if (s.trooper && s.trooper.phase !== 'under' && s.trooper.phase !== 'up') return null;
	if (players.some((p) => fromHive(rules.hive!.at, p) < HIVE.wakes)) return null;
	const { position, heading, before } = s;
	const still = s.speed === 0 && before.position === position && before.heading === heading;
	return { scout: still ? s : { ...s, speed: 0, before: { position, heading } } };
}

/** What `RunRules.hive` brings with it, for `stepRun`. */
export const HIVE_CODE = { begun, hides, hiveStep, guardPulses, untold, strays, idles } as const;
